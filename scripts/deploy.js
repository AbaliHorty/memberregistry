import hre from "hardhat";
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function main() {
  console.log("Deploying MembershipRegistry...");
  
  // Get the deployer account
  const [deployer] = await hre.ethers.getSigners();
  console.log("Deploying with account:", deployer.address);
  
  const balance = await hre.ethers.provider.getBalance(deployer.address);
  console.log("Account balance:", hre.ethers.formatEther(balance), "ETH");

  // Deploy the contract
  const MembershipRegistry = await hre.ethers.getContractFactory("MembershipRegistry");
  const membershipRegistry = await MembershipRegistry.deploy();
  
  await membershipRegistry.waitForDeployment();
  
  const contractAddress = await membershipRegistry.getAddress();
  console.log("MembershipRegistry deployed to:", contractAddress);
  
  // Verify deployment
  console.log("\nVerifying deployment...");
  const hasAdminRole = await membershipRegistry.hasRole(
    await membershipRegistry.ADMIN_ROLE(),
    deployer.address
  );
  console.log("Deployer has ADMIN_ROLE:", hasAdminRole);
  
  // Get tier prices
  const tierPrices = {
    STANDARD: await membershipRegistry.tierPrices(1),
    PREMIUM: await membershipRegistry.tierPrices(2),
    VIP: await membershipRegistry.tierPrices(3)
  };
  
  console.log("\nTier Prices:");
  console.log("  Standard:", hre.ethers.formatEther(tierPrices.STANDARD), "ETH");
  console.log("  Premium:", hre.ethers.formatEther(tierPrices.PREMIUM), "ETH");
  console.log("  VIP:", hre.ethers.formatEther(tierPrices.VIP), "ETH");
  
  // Save deployment info
  const deploymentInfo = {
    contractAddress,
    deployer: deployer.address,
    network: hre.network.name,
    chainId: (await hre.ethers.provider.getNetwork()).chainId.toString(),
    tierPrices: {
      STANDARD: hre.ethers.formatEther(tierPrices.STANDARD),
      PREMIUM: hre.ethers.formatEther(tierPrices.PREMIUM),
      VIP: hre.ethers.formatEther(tierPrices.VIP)
    },
    deploymentTime: new Date().toISOString()
  };
  
  // Save to file
  const deploymentPath = path.join(__dirname, '..', 'deployment.json');
  fs.writeFileSync(deploymentPath, JSON.stringify(deploymentInfo, null, 2));
  console.log("\nDeployment info saved to:", deploymentPath);
  
  // Update .env file for frontend
  const envPath = path.join(__dirname, '..', '.env');
  let envContent = '';
  
  if (fs.existsSync(envPath)) {
    envContent = fs.readFileSync(envPath, 'utf8');
  }
  
  // Update or add CONTRACT_ADDRESS
  if (envContent.includes('VITE_CONTRACT_ADDRESS=')) {
    envContent = envContent.replace(
      /VITE_CONTRACT_ADDRESS=.*/,
      `VITE_CONTRACT_ADDRESS=${contractAddress}`
    );
  } else {
    envContent += `\nVITE_CONTRACT_ADDRESS=${contractAddress}`;
  }
  
  fs.writeFileSync(envPath, envContent);
  console.log("Updated .env with contract address");
  
  // Wait for block confirmations on live networks
  if (hre.network.name !== 'hardhat' && hre.network.name !== 'localhost') {
    console.log("\nWaiting for block confirmations...");
    await membershipRegistry.deploymentTransaction().wait(5);
    console.log("Confirmed!");
    
    // Verify on Etherscan if API key is available
    if (process.env.ETHERSCAN_API_KEY) {
      console.log("\nVerifying on Etherscan...");
      try {
        await hre.run("verify:verify", {
          address: contractAddress,
          constructorArguments: []
        });
        console.log("Etherscan verification complete!");
      } catch (err) {
        console.log("Etherscan verification failed:", err.message);
      }
    }
  }
  
  console.log("\n✅ Deployment complete!");
  console.log("\nNext steps:");
  console.log("1. Update .env file with RPC_URL if using a live network");
  console.log("2. Run 'npm run dev' to start the frontend");
  console.log("3. Run 'node backend/server.js' to start the backend");
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
