import React, { useState, useEffect } from 'react';
import { ethers } from 'ethers';
import './App.css';

const CONTRACT_ADDRESS = import.meta.env.VITE_CONTRACT_ADDRESS || "";
const BACKEND_URL = import.meta.env.VITE_BACKEND_URL || "http://localhost:3001";

const ABI = [
  "function joinRegistry(uint8 tier) public payable",
  "function upgradeMembership(uint8 newTier) public payable",
  "function renewMembership() public payable",
  "function hasActiveMembership(address user) view returns (bool)",
  "function getMemberDetails(address user) view returns (tuple(uint256 tokenId, uint8 tier, uint256 joinDate, uint256 expiryDate, bool isActive, string metadataURI))",
  "function getMembershipTier(address user) view returns (uint8)",
  "function hasAccess(address user, uint8 minimumTier) view returns (bool)",
  "function tierPrices(uint8 tier) view returns (uint256)",
  "function getTotalMembers() view returns (uint256)",
  "function getTierMemberCount(uint8 tier) view returns (uint256)",
  "function revokeMembership(address user) external",
  "function pause() external",
  "function unpause() external",
  "function withdrawFunds() external",
  "event MemberJoined(address indexed member, uint256 tokenId, uint8 tier)",
  "event MemberUpgraded(address indexed member, uint8 newTier)",
  "event MemberRenewed(address indexed member, uint256 newExpiry)"
];

const TIER_NAMES = ['None', 'Standard', 'Premium', 'VIP'];
const TIER_COLORS = ['#999', '#4CAF50', '#2196F3', '#9C27B0'];

function App() {
  const [account, setAccount] = useState(null);
  const [provider, setProvider] = useState(null);
  const [signer, setSigner] = useState(null);
  const [contract, setContract] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);
  const [joiningTier, setJoiningTier] = useState(null);
  const [activeTab, setActiveTab] = useState('membership');
  
  // Membership state
  const [membership, setMembership] = useState(null);
  const [tierPrices, setTierPrices] = useState({});
  const [contractStats, setContractStats] = useState(null);
  
  // Content access state
  const [accessContent, setAccessContent] = useState({});
  const [backendData, setBackendData] = useState(null);

  // Check if wallet is connected on load
  useEffect(() => {
    checkIfWalletIsConnected();
  }, []);

  // Setup contract when account changes
  useEffect(() => {
    if (account && window.ethereum) {
      setupContract();
    }
  }, [account]);

  // Fetch membership data when contract is ready
  useEffect(() => {
    if (contract && account) {
      fetchMembershipData();
      fetchTierPrices();
      fetchContractStats();
    }
  }, [contract, account]);

  function handleAccountsChanged(accounts) {
    if (accounts.length === 0) {
      setAccount(null);
      setContract(null);
      setMembership(null);
    } else {
      setAccount(accounts[0]);
    }
  }

  async function checkIfWalletIsConnected() {
    if (!window.ethereum) return;
    
    try {
      const accounts = await window.ethereum.request({ method: 'eth_accounts' });
      if (accounts.length > 0) {
        setAccount(accounts[0]);
      }
      
      // Listen for account changes
      window.ethereum.on('accountsChanged', handleAccountsChanged);
      window.ethereum.on('chainChanged', () => window.location.reload());
    } catch (err) {
      console.error("Error checking wallet connection:", err);
    }
    
    return () => {
      if (window.ethereum) {
        window.ethereum.removeListener('accountsChanged', handleAccountsChanged);
      }
    };
  }

  async function setupContract() {
    try {
      const provider = new ethers.BrowserProvider(window.ethereum);
      const signer = await provider.getSigner();
      const contract = new ethers.Contract(CONTRACT_ADDRESS, ABI, signer);
      
      setProvider(provider);
      setSigner(signer);
      setContract(contract);
    } catch (err) {
      console.error("Contract setup error:", err);
      setError("Failed to setup contract connection");
    }
  }

  async function fetchMembershipData() {
    if (!contract || !account) return;
    
    try {
      const [hasMembership, tier, details] = await Promise.all([
        contract.hasActiveMembership(account),
        contract.getMembershipTier(account),
        contract.getMemberDetails(account)
      ]);
      
      const tierNumber = Number(tier);
      setMembership({
        hasMembership,
        tier: tierNumber,
        tierName: TIER_NAMES[tierNumber],
        tokenId: details.tokenId.toString(),
        joinDate: new Date(Number(details.joinDate) * 1000),
        expiryDate: new Date(Number(details.expiryDate) * 1000),
        isActive: details.isActive,
        timeRemaining: Math.max(0, Number(details.expiryDate) - Math.floor(Date.now() / 1000))
      });
    } catch (err) {
      console.error("Error fetching membership:", err);
    }
  }

  async function fetchTierPrices() {
    if (!contract) return;
    
    try {
      const [standard, premium, vip] = await Promise.all([
        contract.tierPrices(1),
        contract.tierPrices(2),
        contract.tierPrices(3)
      ]);
      
      setTierPrices({
        1: ethers.formatEther(standard),
        2: ethers.formatEther(premium),
        3: ethers.formatEther(vip)
      });
    } catch (err) {
      console.error("Error fetching tier prices:", err);
    }
  }

  async function fetchContractStats() {
    if (!contract) return;
    
    try {
      const [total, standard, premium, vip] = await Promise.all([
        contract.getTotalMembers(),
        contract.getTierMemberCount(1),
        contract.getTierMemberCount(2),
        contract.getTierMemberCount(3)
      ]);
      
      setContractStats({
        total: total.toString(),
        standard: standard.toString(),
        premium: premium.toString(),
        vip: vip.toString()
      });
    } catch (err) {
      console.error("Error fetching stats:", err);
    }
  }

  async function connectWallet() {
    setError(null);
    
    if (!window.ethereum) {
      setError(
        <span>
          MetaMask not detected. Please{' '}
          <a href="https://metamask.io/download/" target="_blank" rel="noopener noreferrer">
            install MetaMask
          </a>
        </span>
      );
      return;
    }
    
    try {
      setLoading(true);
      const accounts = await window.ethereum.request({ method: 'eth_requestAccounts' });
      setAccount(accounts[0]);
    } catch (err) {
      if (err.code === 4001) {
        setError("Connection rejected. Please approve the MetaMask connection.");
      } else {
        setError(`Connection failed: ${err.message}`);
      }
    } finally {
      setLoading(false);
    }
  }

  async function joinRegistry(tier) {
    setError(null);
    
    if (!CONTRACT_ADDRESS) {
      setError("Contract not deployed. Please deploy first.");
      return;
    }

    try {
      setJoiningTier(tier);
      const price = await contract.tierPrices(tier);
      const tx = await contract.joinRegistry(tier, { value: price });
      await tx.wait();
      
      await fetchMembershipData();
      await fetchContractStats();
      alert(`Welcome! You've joined as a ${TIER_NAMES[tier]} member.`);
    } catch (err) {
      setError(`Transaction failed: ${err.reason || err.message}`);
      console.error(err);
    } finally {
      setJoiningTier(null);
    }
  }

  async function upgradeMembership(newTier) {
    setError(null);
    
    try {
      setLoading(true);
      const currentTier = membership.tier;
      const currentPrice = await contract.tierPrices(currentTier);
      const newPrice = await contract.tierPrices(newTier);
      const upgradeCost = newPrice - currentPrice;
      
      const tx = await contract.upgradeMembership(newTier, { value: upgradeCost });
      await tx.wait();
      
      await fetchMembershipData();
      alert(`Upgraded to ${TIER_NAMES[newTier]}!`);
    } catch (err) {
      setError(`Upgrade failed: ${err.reason || err.message}`);
      console.error(err);
    } finally {
      setLoading(false);
    }
  }

  async function renewMembership() {
    setError(null);
    
    try {
      setLoading(true);
      const price = await contract.tierPrices(membership.tier);
      const tx = await contract.renewMembership({ value: price });
      await tx.wait();
      
      await fetchMembershipData();
      alert("Membership renewed successfully!");
    } catch (err) {
      setError(`Renewal failed: ${err.reason || err.message}`);
      console.error(err);
    } finally {
      setLoading(false);
    }
  }

  async function fetchBackendContent(endpoint) {
    if (!account) return;
    
    try {
      const response = await fetch(`${BACKEND_URL}/api/content/${endpoint}?address=${account}`);
      const data = await response.json();
      
      if (response.ok) {
        setAccessContent(prev => ({ ...prev, [endpoint]: data }));
      } else {
        setAccessContent(prev => ({ ...prev, [endpoint]: { error: data.error } }));
      }
    } catch (err) {
      setAccessContent(prev => ({ ...prev, [endpoint]: { error: "Backend unavailable" } }));
    }
  }

  function formatTimeRemaining(seconds) {
    const days = Math.floor(seconds / 86400);
    const hours = Math.floor((seconds % 86400) / 3600);
    return `${days}d ${hours}h`;
  }

  // Render functions
  function renderMembershipCard() {
    if (!membership || !membership.hasMembership) {
      return (
        <div className="membership-card empty">
          <h3>No Active Membership</h3>
          <p>Join the registry to access exclusive content and features.</p>
          <div className="tier-options">
            {[1, 2, 3].map(tier => (
              <div key={tier} className="tier-card" style={{ borderColor: TIER_COLORS[tier] }}>
                <h4>{TIER_NAMES[tier]}</h4>
                <p className="price">{tierPrices[tier] || '...'} ETH</p>
                <ul>
                  {tier === 1 && <li>Basic forums</li>}
                  {tier === 1 && <li>Newsletter access</li>}
                  {tier === 2 && <li>All Standard features</li>}
                  {tier === 2 && <li>Premium analytics</li>}
                  {tier === 2 && <li>Early access</li>}
                  {tier === 3 && <li>All Premium features</li>}
                  {tier === 3 && <li>1-on-1 consultations</li>}
                  {tier === 3 && <li>Governance voting</li>}
                </ul>
                <button 
                  onClick={() => joinRegistry(tier)}
                  disabled={joiningTier !== null}
                  style={{ backgroundColor: TIER_COLORS[tier] }}
                >
                  {joiningTier === tier ? 'Processing...' : `Join ${TIER_NAMES[tier]}`}
                </button>
              </div>
            ))}
          </div>
        </div>
      );
    }

    const isExpiringSoon = membership.timeRemaining < 7 * 86400; // 7 days
    const isExpired = membership.timeRemaining === 0;

    return (
      <div className="membership-card active" style={{ borderColor: TIER_COLORS[membership.tier] }}>
        <div className="membership-header">
          <h3 style={{ color: TIER_COLORS[membership.tier] }}>
            {membership.tierName} Member
          </h3>
          <span className="token-id">Token #{membership.tokenId}</span>
        </div>
        
        <div className="membership-details">
          <div className="detail-row">
            <span>Member Since:</span>
            <span>{membership.joinDate.toLocaleDateString()}</span>
          </div>
          <div className="detail-row">
            <span>Expires:</span>
            <span className={isExpiringSoon || isExpired ? 'warning' : ''}>
              {membership.expiryDate.toLocaleDateString()}
              {' '}
              ({isExpired ? 'Expired' : formatTimeRemaining(membership.timeRemaining) + ' remaining'})
            </span>
          </div>
          <div className="detail-row">
            <span>Status:</span>
            <span className={membership.isActive ? 'active' : 'inactive'}>
              {membership.isActive ? 'Active' : 'Inactive'}
            </span>
          </div>
        </div>

        <div className="membership-actions">
          {membership.tier < 3 && (
            <button 
              onClick={() => upgradeMembership(membership.tier + 1)}
              disabled={loading}
              className="upgrade-btn"
            >
              Upgrade to {TIER_NAMES[membership.tier + 1]}
            </button>
          )}
          <button 
            onClick={renewMembership}
            disabled={loading}
            className="renew-btn"
          >
            Renew Membership
          </button>
        </div>
      </div>
    );
  }

  function renderContentAccess() {
    return (
      <div className="content-access">
        <h3>Token-Gated Content</h3>
        <div className="content-tiers">
          {['basic', 'premium', 'vip'].map(tier => {
            const tierNum = tier === 'basic' ? 1 : tier === 'premium' ? 2 : 3;
            const hasAccess = membership && membership.tier >= tierNum && membership.hasMembership;
            const content = accessContent[tier];
            
            return (
              <div 
                key={tier} 
                className={`content-card ${hasAccess ? 'unlocked' : 'locked'}`}
                style={{ borderColor: TIER_COLORS[tierNum] }}
              >
                <div className="content-header">
                  <h4>{TIER_NAMES[tierNum]} Content</h4>
                  <span className={`status ${hasAccess ? 'unlocked' : 'locked'}`}>
                    {hasAccess ? '✓ Unlocked' : '✗ Locked'}
                  </span>
                </div>
                
                {hasAccess ? (
                  <>
                    <p>You have access to {tier} content.</p>
                    <button onClick={() => fetchBackendContent(tier)}>
                      Load Content
                    </button>
                    {content && content.features && (
                      <ul className="feature-list">
                        {content.features.map((feature, i) => (
                          <li key={i}>{feature}</li>
                        ))}
                      </ul>
                    )}
                    {content && content.error && (
                      <p className="error">{content.error}</p>
                    )}
                  </>
                ) : (
                  <>
                    <p>Upgrade to {TIER_NAMES[tierNum]} to unlock this content.</p>
                    {membership && membership.hasMembership && (
                      <button 
                        onClick={() => upgradeMembership(tierNum)}
                        disabled={loading}
                      >
                        Upgrade Now
                      </button>
                    )}
                  </>
                )}
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  function renderStats() {
    if (!contractStats) return null;
    
    return (
      <div className="stats-section">
        <h3>Registry Statistics</h3>
        <div className="stats-grid">
          <div className="stat-card">
            <span className="stat-value">{contractStats.total}</span>
            <span className="stat-label">Total Members</span>
          </div>
          <div className="stat-card" style={{ borderColor: TIER_COLORS[1] }}>
            <span className="stat-value">{contractStats.standard}</span>
            <span className="stat-label">Standard</span>
          </div>
          <div className="stat-card" style={{ borderColor: TIER_COLORS[2] }}>
            <span className="stat-value">{contractStats.premium}</span>
            <span className="stat-label">Premium</span>
          </div>
          <div className="stat-card" style={{ borderColor: TIER_COLORS[3] }}>
            <span className="stat-value">{contractStats.vip}</span>
            <span className="stat-label">VIP</span>
          </div>
        </div>
      </div>
    );
  }

  if (!account) {
    return (
      <div className="app">
        <header>
          <h1>Membership Registry</h1>
          <p>Token-gated membership system with exclusive benefits</p>
        </header>
        
        <main className="connect-section">
          {error && (
            <div className="error-banner">
              ⚠️ {error}
            </div>
          )}
          
          <div className="connect-card">
            <h2>Connect Your Wallet</h2>
            <p>Connect your MetaMask wallet to access the membership registry.</p>
            <button 
              onClick={connectWallet} 
              disabled={loading}
              className="connect-btn"
            >
              {loading ? 'Connecting...' : 'Connect Wallet'}
            </button>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="app">
      <header>
        <h1>Membership Registry</h1>
        <div className="account-info">
          <span className="account-label">Connected:</span>
          <code className="account-address">
            {account.slice(0, 6)}...{account.slice(-4)}
          </code>
          {membership && membership.hasMembership && (
            <span 
              className="tier-badge"
              style={{ backgroundColor: TIER_COLORS[membership.tier] }}
            >
              {membership.tierName}
            </span>
          )}
        </div>
      </header>

      {error && (
        <div className="error-banner">
          ⚠️ {error}
        </div>
      )}

      <nav className="tabs">
        <button 
          className={activeTab === 'membership' ? 'active' : ''}
          onClick={() => setActiveTab('membership')}
        >
          Membership
        </button>
        <button 
          className={activeTab === 'content' ? 'active' : ''}
          onClick={() => setActiveTab('content')}
        >
          Content Access
        </button>
        <button 
          className={activeTab === 'stats' ? 'active' : ''}
          onClick={() => setActiveTab('stats')}
        >
          Statistics
        </button>
      </nav>

      <main>
        {activeTab === 'membership' && (
          <>
            {renderMembershipCard()}
            {renderStats()}
          </>
        )}
        
        {activeTab === 'content' && renderContentAccess()}
        
        {activeTab === 'stats' && renderStats()}
      </main>

      <footer>
        <p>Contract: {CONTRACT_ADDRESS ? `${CONTRACT_ADDRESS.slice(0, 6)}...${CONTRACT_ADDRESS.slice(-4)}` : 'Not configured'}</p>
      </footer>
    </div>
  );
}

export default App;
