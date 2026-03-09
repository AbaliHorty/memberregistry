const express = require('express');
const cors = require('cors');
const { ethers } = require('ethers');
const app = express();
app.use(cors());

const PROVIDER_URL = "YOUR_RPC_URL"; // e.g., Alchemy or Infura
const CONTRACT_ADDRESS = "0xYourContractAddress";
const ABI = [ "function balanceOf(address owner) view returns (uint256)" ];

const provider = new ethers.JsonRpcProvider(PROVIDER_URL);
const contract = new ethers.Contract(CONTRACT_ADDRESS, ABI, provider);

app.get('/api/protected-content', async (req, res) => {
    const userAddress = req.query.address;

    try {
        const balance = await contract.balanceOf(userAddress);
        if (balance > 0) {
            res.json({ content: "Welcome to the secret member area!" });
        } else {
            res.status(403).json({ error: "Access Denied: Membership token required." });
        }
    } catch (error) {
        res.status(500).send(error.message);
    }
});

app.listen(3001, () => console.log('Backend running on port 3001'));