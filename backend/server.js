import express from 'express';
import cors from 'cors';
import { ethers } from 'ethers';
import sqlite3 from 'sqlite3';
import path from 'path';
import dotenv from 'dotenv';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.join(__dirname, '..', '.env') });

const app = express();
app.use(cors());
app.use(express.json());

// Database setup
const dbPath = path.join(__dirname, 'members.db');
const db = new sqlite3.Database(dbPath);

// Initialize database tables
db.serialize(() => {
    // Members table
    db.run(`CREATE TABLE IF NOT EXISTS members (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        address TEXT UNIQUE NOT NULL,
        token_id INTEGER,
        tier TEXT NOT NULL,
        join_date INTEGER,
        expiry_date INTEGER,
        is_active BOOLEAN DEFAULT 1,
        email TEXT,
        username TEXT,
        metadata TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`);

    // Activity log table
    db.run(`CREATE TABLE IF NOT EXISTS activity_log (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        member_address TEXT,
        action TEXT NOT NULL,
        details TEXT,
        timestamp DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (member_address) REFERENCES members(address)
    )`);

    // Protected content access log
    db.run(`CREATE TABLE IF NOT EXISTS access_log (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        member_address TEXT,
        resource TEXT NOT NULL,
        granted BOOLEAN NOT NULL,
        timestamp DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (member_address) REFERENCES members(address)
    )`);
});

// Contract setup
const PROVIDER_URL = process.env.RPC_URL || "http://localhost:8545";
const CONTRACT_ADDRESS = process.env.CONTRACT_ADDRESS;
const PRIVATE_KEY = process.env.BACKEND_PRIVATE_KEY;

const provider = new ethers.JsonRpcProvider(PROVIDER_URL);
let signer = null;
let contract = null;

if (PRIVATE_KEY) {
    signer = new ethers.Wallet(PRIVATE_KEY, provider);
}

const ABI = [
    "function hasActiveMembership(address user) view returns (bool)",
    "function getMemberDetails(address user) view returns (tuple(uint256 tokenId, uint8 tier, uint256 joinDate, uint256 expiryDate, bool isActive, string metadataURI))",
    "function getMembershipTier(address user) view returns (uint8)",
    "function hasAccess(address user, uint8 minimumTier) view returns (bool)",
    "function balanceOf(address owner) view returns (uint256)",
    "function getTotalMembers() view returns (uint256)",
    "function getTierMemberCount(uint8 tier) view returns (uint256)",
    "event MemberJoined(address indexed member, uint256 tokenId, uint8 tier)",
    "event MemberUpgraded(address indexed member, uint8 newTier)",
    "event MemberRenewed(address indexed member, uint256 newExpiry)"
];

if (CONTRACT_ADDRESS) {
    contract = new ethers.Contract(CONTRACT_ADDRESS, ABI, signer || provider);
}

// Middleware to verify membership
async function verifyMembership(req, res, next) {
    const { address } = req.query;
    
    if (!address) {
        return res.status(400).json({ error: "Address required" });
    }
    
    if (!contract) {
        return res.status(500).json({ error: "Contract not configured" });
    }
    
    try {
        const hasMembership = await contract.hasActiveMembership(address);
        if (!hasMembership) {
            logAccess(address, req.path, false);
            return res.status(403).json({ error: "Access Denied: Active membership required" });
        }
        
        req.memberAddress = address;
        logAccess(address, req.path, true);
        next();
    } catch (error) {
        console.error("Verification error:", error);
        res.status(500).json({ error: "Verification failed" });
    }
}

// Helper functions
function logActivity(address, action, details = null) {
    db.run(
        'INSERT INTO activity_log (member_address, action, details) VALUES (?, ?, ?)',
        [address, action, details ? JSON.stringify(details) : null]
    );
}

function logAccess(address, resource, granted) {
    db.run(
        'INSERT INTO access_log (member_address, resource, granted) VALUES (?, ?, ?)',
        [address, resource, granted]
    );
}

function syncMemberWithBlockchain(address) {
    if (!contract) return;
    
    contract.getMemberDetails(address).then(details => {
        const tierNames = ['NONE', 'STANDARD', 'PREMIUM', 'VIP'];
        db.run(
            `INSERT INTO members (address, token_id, tier, join_date, expiry_date, is_active)
             VALUES (?, ?, ?, ?, ?, ?)
             ON CONFLICT(address) DO UPDATE SET
             token_id = excluded.token_id,
             tier = excluded.tier,
             join_date = excluded.join_date,
             expiry_date = excluded.expiry_date,
             is_active = excluded.is_active,
             updated_at = CURRENT_TIMESTAMP`,
            [
                address,
                details.tokenId.toString(),
                tierNames[details.tier],
                details.joinDate.toString(),
                details.expiryDate.toString(),
                details.isActive ? 1 : 0
            ]
        );
    }).catch(console.error);
}

// Routes

// Health check
app.get('/api/health', (req, res) => {
    res.json({ 
        status: 'ok', 
        contractConnected: !!contract,
        contractAddress: CONTRACT_ADDRESS
    });
});

// Get all members (admin only in production)
app.get('/api/members', (req, res) => {
    db.all(
        'SELECT * FROM members ORDER BY created_at DESC',
        [],
        (err, rows) => {
            if (err) {
                return res.status(500).json({ error: err.message });
            }
            res.json(rows);
        }
    );
});

// Get member by address
app.get('/api/members/:address', (req, res) => {
    const { address } = req.params;
    
    db.get(
        'SELECT * FROM members WHERE address = ?',
        [address],
        async (err, row) => {
            if (err) {
                return res.status(500).json({ error: err.message });
            }
            
            if (!row && contract) {
                // Sync from blockchain if not in DB
                try {
                    const details = await contract.getMemberDetails(address);
                    if (details.isActive) {
                        syncMemberWithBlockchain(address);
                        return res.json({
                            address,
                            token_id: details.tokenId.toString(),
                            tier: ['NONE', 'STANDARD', 'PREMIUM', 'VIP'][details.tier],
                            join_date: details.joinDate.toString(),
                            expiry_date: details.expiryDate.toString(),
                            is_active: details.isActive
                        });
                    }
                } catch (e) {
                    console.error("Sync error:", e);
                }
            }
            
            if (!row) {
                return res.status(404).json({ error: "Member not found" });
            }
            
            res.json(row);
        }
    );
});

// Update member profile
app.post('/api/members/:address/profile', (req, res) => {
    const { address } = req.params;
    const { email, username, metadata } = req.body;
    
    db.run(
        `UPDATE members SET email = ?, username = ?, metadata = ?, updated_at = CURRENT_TIMESTAMP
         WHERE address = ?`,
        [email, username, metadata ? JSON.stringify(metadata) : null, address],
        function(err) {
            if (err) {
                return res.status(500).json({ error: err.message });
            }
            
            if (this.changes === 0) {
                return res.status(404).json({ error: "Member not found" });
            }
            
            logActivity(address, 'PROFILE_UPDATED', { email, username });
            res.json({ message: "Profile updated" });
        }
    );
});

// Check membership status
app.get('/api/membership/status', async (req, res) => {
    const { address } = req.query;
    
    if (!address) {
        return res.status(400).json({ error: "Address required" });
    }
    
    if (!contract) {
        return res.status(500).json({ error: "Contract not configured" });
    }
    
    try {
        const [hasMembership, tier, details] = await Promise.all([
            contract.hasActiveMembership(address),
            contract.getMembershipTier(address),
            contract.getMemberDetails(address)
        ]);
        
        const tierNames = ['NONE', 'STANDARD', 'PREMIUM', 'VIP'];
        
        res.json({
            address,
            hasMembership,
            tier: tierNames[tier],
            tierLevel: tier,
            tokenId: details.tokenId.toString(),
            joinDate: details.joinDate.toString(),
            expiryDate: details.expiryDate.toString(),
            isActive: details.isActive,
            timeRemaining: hasMembership ? 
                Math.max(0, Number(details.expiryDate) - Math.floor(Date.now() / 1000)) : 0
        });
    } catch (error) {
        console.error("Status check error:", error);
        res.status(500).json({ error: "Failed to check membership status" });
    }
});

// Token-gated content endpoints
app.get('/api/content/basic', verifyMembership, (req, res) => {
    res.json({
        content: "Welcome to the member area!",
        memberAddress: req.memberAddress,
        tier: "STANDARD",
        features: ["Basic forums", "Newsletter", "Community chat"]
    });
});

app.get('/api/content/premium', verifyMembership, async (req, res) => {
    const { address } = req.query;
    
    try {
        const hasPremium = await contract.hasAccess(address, 2); // PREMIUM = 2
        
        if (!hasPremium) {
            logAccess(address, 'premium-content', false);
            return res.status(403).json({ 
                error: "Premium access required",
                upgradeUrl: "/upgrade"
            });
        }
        
        res.json({
            content: "Welcome to the premium area!",
            memberAddress: address,
            tier: "PREMIUM",
            features: [
                "All standard features",
                "Premium analytics",
                "Early access to features",
                "Priority support",
                "Exclusive content"
            ]
        });
    } catch (error) {
        res.status(500).json({ error: "Access check failed" });
    }
});

app.get('/api/content/vip', verifyMembership, async (req, res) => {
    const { address } = req.query;
    
    try {
        const hasVip = await contract.hasAccess(address, 3); // VIP = 3
        
        if (!hasVip) {
            logAccess(address, 'vip-content', false);
            return res.status(403).json({ 
                error: "VIP access required",
                upgradeUrl: "/upgrade"
            });
        }
        
        res.json({
            content: "Welcome to the VIP lounge!",
            memberAddress: address,
            tier: "VIP",
            features: [
                "All premium features",
                "1-on-1 consultations",
                "Governance voting",
                "Revenue sharing",
                "Exclusive events"
            ]
        });
    } catch (error) {
        res.status(500).json({ error: "Access check failed" });
    }
});

// Get member activity
app.get('/api/members/:address/activity', (req, res) => {
    const { address } = req.params;
    
    db.all(
        'SELECT * FROM activity_log WHERE member_address = ? ORDER BY timestamp DESC LIMIT 50',
        [address],
        (err, rows) => {
            if (err) {
                return res.status(500).json({ error: err.message });
            }
            res.json(rows);
        }
    );
});

// Get access log
app.get('/api/access-log', (req, res) => {
    db.all(
        'SELECT * FROM access_log ORDER BY timestamp DESC LIMIT 100',
        [],
        (err, rows) => {
            if (err) {
                return res.status(500).json({ error: err.message });
            }
            res.json(rows);
        }
    );
});

// Get contract stats
app.get('/api/stats', async (req, res) => {
    if (!contract) {
        return res.status(500).json({ error: "Contract not configured" });
    }
    
    try {
        const [totalMembers, standardCount, premiumCount, vipCount] = await Promise.all([
            contract.getTotalMembers(),
            contract.getTierMemberCount(1),
            contract.getTierMemberCount(2),
            contract.getTierMemberCount(3)
        ]);
        
        res.json({
            totalMembers: totalMembers.toString(),
            tierBreakdown: {
                standard: standardCount.toString(),
                premium: premiumCount.toString(),
                vip: vipCount.toString()
            }
        });
    } catch (error) {
        res.status(500).json({ error: "Failed to fetch stats" });
    }
});

// Webhook for contract events
app.post('/api/webhook/contract-events', (req, res) => {
    const { event, args } = req.body;
    
    console.log('Contract event received:', event, args);
    
    if (event === 'MemberJoined') {
        const [member, tokenId, tier] = args;
        const tierNames = ['NONE', 'STANDARD', 'PREMIUM', 'VIP'];
        
        db.run(
            `INSERT INTO members (address, token_id, tier, is_active)
             VALUES (?, ?, ?, 1)
             ON CONFLICT(address) DO UPDATE SET
             token_id = excluded.token_id,
             tier = excluded.tier,
             is_active = 1,
             updated_at = CURRENT_TIMESTAMP`,
            [member, tokenId.toString(), tierNames[tier]]
        );
        
        logActivity(member, 'MEMBER_JOINED', { tokenId: tokenId.toString(), tier: tierNames[tier] });
    }
    
    if (event === 'MemberUpgraded') {
        const [member, newTier] = args;
        const tierNames = ['NONE', 'STANDARD', 'PREMIUM', 'VIP'];
        
        db.run(
            'UPDATE members SET tier = ?, updated_at = CURRENT_TIMESTAMP WHERE address = ?',
            [tierNames[newTier], member]
        );
        
        logActivity(member, 'MEMBER_UPGRADED', { newTier: tierNames[newTier] });
    }
    
    res.json({ received: true });
});

const PORT = process.env.PORT || 3001;
app.listen(PORT, () => {
    console.log(`Backend running on port ${PORT}`);
    console.log(`Database: ${dbPath}`);
    console.log(`Contract: ${CONTRACT_ADDRESS || 'Not configured'}`);
});

export default app;
