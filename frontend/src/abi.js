// The contract functions in ethers "human-readable" form.
// Must match contracts/WarrantyNFT.sol. If Person 4 changes a function, update it here too.
export const WARRANTY_ABI = [
  // --- agreed functions (used by the pages) ---
  "function registerShop(address shop)",
  "function removeShop(address shop)",
  "function isShop(address shop) view returns (bool)",
  "function owner() view returns (address)",
  "function mintWarranty(address buyer, bytes32 serialHash, string productName, uint64 endDate) returns (uint256)",
  "function transferFrom(address from, address to, uint256 tokenId)",
  "function checkWarranty(bytes32 serialHash) view returns (address issuer, address owner, uint64 endDate, bool valid)",
  "function warrantiesOf(address owner) view returns (uint256[])",
  "function getWarranty(uint256 tokenId) view returns (bytes32 serialHash, string productName, uint64 endDate, address issuer, bool valid)",

  // --- extra functions ---
  "function registerShopWithName(address shop, string name)",
  "function updateShopName(address shop, string name)",
  "function shopInfo(address shop) view returns (bool approved, string name, uint64 registeredAt, uint32 warrantiesIssued)",
  "function getShops() view returns (address[])",
  "function voidWarranty(uint256 tokenId)",
  "function tokenIdOfSerial(bytes32 serialHash) view returns (uint256)",
  "function warrantyDetails(uint256 tokenId) view returns (tuple(uint256 tokenId, bytes32 serialHash, string productName, address issuer, string issuerName, bool issuerApproved, address owner, uint64 issuedAt, uint64 endDate, uint32 transferCount, bool valid))",
  "function warrantyDetailsBySerial(bytes32 serialHash) view returns (tuple(uint256 tokenId, bytes32 serialHash, string productName, address issuer, string issuerName, bool issuerApproved, address owner, uint64 issuedAt, uint64 endDate, uint32 transferCount, bool valid))",
  "function paused() view returns (bool)",
  "function pause()",
  "function unpause()",

  // --- events ---
  "event ShopRegistered(address indexed shop, string name)",
  "event ShopRemoved(address indexed shop)",
  "event WarrantyIssued(uint256 indexed tokenId, address indexed shop, address indexed buyer, bytes32 serialHash)",
  "event WarrantyVoided(uint256 indexed tokenId, address indexed shop, bytes32 serialHash)",

  // --- errors, so ethers shows their names instead of "unknown custom error" ---
  "error InvalidAddress()",
  "error AlreadyRegistered(address shop)",
  "error NotRegistered(address shop)",
  "error NotApprovedShop(address caller)",
  "error BuyerCannotBeIssuer()",
  "error EmptySerial()",
  "error EmptyProductName()",
  "error NameTooLong(uint256 length, uint256 maxLength)",
  "error InvalidCharacterInName()",
  "error EndDateNotInFuture(uint64 endDate)",
  "error WarrantyPeriodTooLong(uint64 endDate, uint256 latestAllowed)",
  "error SerialAlreadyHasWarranty(bytes32 serialHash, uint256 existingTokenId)",
  "error NoWarrantyForSerial(bytes32 serialHash)",
  "error NotIssuer(address caller, address issuer)",
  "error VoidWindowClosed(uint256 tokenId)",
  "error AlreadyTransferred(uint256 tokenId)",
  "error RenounceDisabled()",
  "error EnforcedPause()",
  "error OwnableUnauthorizedAccount(address account)",
  "error ERC721InsufficientApproval(address operator, uint256 tokenId)",
  "error ERC721IncorrectOwner(address sender, uint256 tokenId, address owner)",
  "error ERC721NonexistentToken(uint256 tokenId)",
  "error ERC721InvalidReceiver(address receiver)",
  "error ERC721InvalidOwner(address owner)",
];
