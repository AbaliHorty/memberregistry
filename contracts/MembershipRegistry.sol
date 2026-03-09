// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "@openzeppelin/contracts/token/ERC721/ERC721.sol";
import "@openzeppelin/contracts/token/ERC721/extensions/ERC721Enumerable.sol";
import "@openzeppelin/contracts/access/AccessControl.sol";
import "@openzeppelin/contracts/utils/Pausable.sol";
import "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/**
 * @title MembershipRegistry
 * @dev Token-gated membership system with role-based access control
 */
contract MembershipRegistry is ERC721, ERC721Enumerable, AccessControl, Pausable, ReentrancyGuard {
    
    // Role definitions
    bytes32 public constant ADMIN_ROLE = keccak256("ADMIN_ROLE");
    bytes32 public constant MODERATOR_ROLE = keccak256("MODERATOR_ROLE");
    bytes32 public constant PREMIUM_ROLE = keccak256("PREMIUM_ROLE");
    bytes32 public constant STANDARD_ROLE = keccak256("STANDARD_ROLE");
    
    // Membership tiers
    enum Tier { NONE, STANDARD, PREMIUM, VIP }
    
    struct Member {
        uint256 tokenId;
        Tier tier;
        uint256 joinDate;
        uint256 expiryDate;
        bool isActive;
        string metadataURI;
    }
    
    // State variables
    uint256 private _tokenIdCounter;
    uint256 public constant STANDARD_PRICE = 0.01 ether;
    uint256 public constant PREMIUM_PRICE = 0.05 ether;
    uint256 public constant VIP_PRICE = 0.1 ether;
    uint256 public constant MEMBERSHIP_DURATION = 365 days;
    
    // Mappings
    mapping(address => Member) public members;
    mapping(uint256 => address) public tokenToMember;
    mapping(Tier => uint256) public tierPrices;
    mapping(Tier => uint256) public tierSupply;
    
    // Events
    event MemberJoined(address indexed member, uint256 tokenId, Tier tier);
    event MemberUpgraded(address indexed member, Tier newTier);
    event MemberRenewed(address indexed member, uint256 newExpiry);
    event MembershipRevoked(address indexed member, uint256 tokenId);
    event TierPriceUpdated(Tier tier, uint256 newPrice);
    event FundsWithdrawn(address indexed admin, uint256 amount);
    
    // Modifiers
    modifier onlyMember() {
        require(balanceOf(msg.sender) > 0, "Not a member");
        require(members[msg.sender].isActive, "Membership not active");
        _;
    }
    
    modifier validTier(Tier tier) {
        require(tier != Tier.NONE, "Invalid tier");
        _;
    }
    
    constructor() ERC721("MembershipRegistry", "MEMBER") {
        _grantRole(DEFAULT_ADMIN_ROLE, msg.sender);
        _grantRole(ADMIN_ROLE, msg.sender);
        
        // Initialize tier prices
        tierPrices[Tier.STANDARD] = STANDARD_PRICE;
        tierPrices[Tier.PREMIUM] = PREMIUM_PRICE;
        tierPrices[Tier.VIP] = VIP_PRICE;
    }
    
    /**
     * @dev Join the registry with a specific tier
     */
    function joinRegistry(Tier tier) external payable validTier(tier) whenNotPaused nonReentrant {
        require(balanceOf(msg.sender) == 0, "Already a member");
        require(msg.value >= tierPrices[tier], "Insufficient payment");
        
        uint256 tokenId = _tokenIdCounter++;
        
        members[msg.sender] = Member({
            tokenId: tokenId,
            tier: tier,
            joinDate: block.timestamp,
            expiryDate: block.timestamp + MEMBERSHIP_DURATION,
            isActive: true,
            metadataURI: ""
        });
        
        tokenToMember[tokenId] = msg.sender;
        tierSupply[tier]++;
        
        _safeMint(msg.sender, tokenId);
        
        // Grant role based on tier
        if (tier == Tier.PREMIUM || tier == Tier.VIP) {
            _grantRole(PREMIUM_ROLE, msg.sender);
        } else {
            _grantRole(STANDARD_ROLE, msg.sender);
        }
        
        // Refund excess payment
        if (msg.value > tierPrices[tier]) {
            payable(msg.sender).transfer(msg.value - tierPrices[tier]);
        }
        
        emit MemberJoined(msg.sender, tokenId, tier);
    }
    
    /**
     * @dev Upgrade membership to a higher tier
     */
    function upgradeMembership(Tier newTier) external payable validTier(newTier) onlyMember nonReentrant {
        Member storage member = members[msg.sender];
        require(uint256(newTier) > uint256(member.tier), "Can only upgrade to higher tier");
        
        uint256 upgradeCost = tierPrices[newTier] - tierPrices[member.tier];
        require(msg.value >= upgradeCost, "Insufficient payment for upgrade");
        
        tierSupply[member.tier]--;
        member.tier = newTier;
        tierSupply[newTier]++;
        
        // Update roles
        if (newTier == Tier.PREMIUM || newTier == Tier.VIP) {
            _grantRole(PREMIUM_ROLE, msg.sender);
            _revokeRole(STANDARD_ROLE, msg.sender);
        }
        
        // Refund excess
        if (msg.value > upgradeCost) {
            payable(msg.sender).transfer(msg.value - upgradeCost);
        }
        
        emit MemberUpgraded(msg.sender, newTier);
    }
    
    /**
     * @dev Renew membership before expiry
     */
    function renewMembership() external payable onlyMember nonReentrant {
        Member storage member = members[msg.sender];
        require(msg.value >= tierPrices[member.tier], "Insufficient payment for renewal");
        
        // If expired, start from now; if not, extend from current expiry
        if (block.timestamp > member.expiryDate) {
            member.expiryDate = block.timestamp + MEMBERSHIP_DURATION;
        } else {
            member.expiryDate += MEMBERSHIP_DURATION;
        }
        
        member.isActive = true;
        
        // Refund excess
        if (msg.value > tierPrices[member.tier]) {
            payable(msg.sender).transfer(msg.value - tierPrices[member.tier]);
        }
        
        emit MemberRenewed(msg.sender, member.expiryDate);
    }
    
    /**
     * @dev Check if an address has an active membership
     */
    function hasActiveMembership(address user) external view returns (bool) {
        return members[user].isActive && members[user].expiryDate > block.timestamp;
    }
    
    /**
     * @dev Get member details
     */
    function getMemberDetails(address user) external view returns (Member memory) {
        return members[user];
    }
    
    /**
     * @dev Get membership tier of a user
     */
    function getMembershipTier(address user) external view returns (Tier) {
        return members[user].tier;
    }
    
    /**
     * @dev Check if user has specific access level
     */
    function hasAccess(address user, Tier minimumTier) external view returns (bool) {
        Member memory member = members[user];
        if (!member.isActive || member.expiryDate <= block.timestamp) {
            return false;
        }
        return uint256(member.tier) >= uint256(minimumTier);
    }
    
    /**
     * @dev Admin: Revoke membership
     */
    function revokeMembership(address user) external onlyRole(ADMIN_ROLE) {
        require(balanceOf(user) > 0, "Not a member");
        
        Member storage member = members[user];
        uint256 tokenId = member.tokenId;
        
        member.isActive = false;
        
        _revokeRole(STANDARD_ROLE, user);
        _revokeRole(PREMIUM_ROLE, user);
        
        _burn(tokenId);
        
        emit MembershipRevoked(user, tokenId);
    }
    
    /**
     * @dev Admin: Update tier price
     */
    function setTierPrice(Tier tier, uint256 newPrice) external onlyRole(ADMIN_ROLE) validTier(tier) {
        tierPrices[tier] = newPrice;
        emit TierPriceUpdated(tier, newPrice);
    }
    
    /**
     * @dev Admin: Pause contract
     */
    function pause() external onlyRole(ADMIN_ROLE) {
        _pause();
    }
    
    /**
     * @dev Admin: Unpause contract
     */
    function unpause() external onlyRole(ADMIN_ROLE) {
        _unpause();
    }
    
    /**
     * @dev Admin: Withdraw funds
     */
    function withdrawFunds() external onlyRole(ADMIN_ROLE) nonReentrant {
        uint256 balance = address(this).balance;
        require(balance > 0, "No funds to withdraw");
        
        payable(msg.sender).transfer(balance);
        emit FundsWithdrawn(msg.sender, balance);
    }
    
    /**
     * @dev Admin: Grant moderator role
     */
    function grantModerator(address user) external onlyRole(ADMIN_ROLE) {
        _grantRole(MODERATOR_ROLE, user);
    }
    
    /**
     * @dev Admin: Revoke moderator role
     */
    function revokeModerator(address user) external onlyRole(ADMIN_ROLE) {
        _revokeRole(MODERATOR_ROLE, user);
    }
    
    /**
     * @dev Get total members count
     */
    function getTotalMembers() external view returns (uint256) {
        return _tokenIdCounter;
    }
    
    /**
     * @dev Get tier member count
     */
    function getTierMemberCount(Tier tier) external view returns (uint256) {
        return tierSupply[tier];
    }
    
    /**
     * @dev Override supportsInterface
     */
    function supportsInterface(bytes4 interfaceId)
        public
        view
        override(ERC721, ERC721Enumerable, AccessControl)
        returns (bool)
    {
        return super.supportsInterface(interfaceId);
    }

    /**
     * @dev Override _update to handle ERC721Enumerable
     */
    function _update(address to, uint256 tokenId, address auth)
        internal
        override(ERC721, ERC721Enumerable)
        returns (address)
    {
        return super._update(to, tokenId, auth);
    }

    /**
     * @dev Override _increaseBalance to handle ERC721Enumerable
     */
    function _increaseBalance(address account, uint128 value)
        internal
        override(ERC721, ERC721Enumerable)
    {
        super._increaseBalance(account, value);
    }
}
