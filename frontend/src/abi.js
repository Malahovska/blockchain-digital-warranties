// The agreed contract functions in ethers "human-readable" form.
// Must match contracts/WarrantyNFT.sol. If Person 4 changes a function, update it here too.
export const WARRANTY_ABI = [
  "function registerShop(address shop)",
  "function removeShop(address shop)",
  "function isShop(address shop) view returns (bool)",
  "function owner() view returns (address)",
  "function mintWarranty(address buyer, bytes32 serialHash, string productName, uint64 endDate) returns (uint256)",
  "function transferFrom(address from, address to, uint256 tokenId)",
  "function checkWarranty(bytes32 serialHash) view returns (address issuer, address owner, uint64 endDate, bool valid)",
  "function warrantiesOf(address owner) view returns (uint256[])",
  "function getWarranty(uint256 tokenId) view returns (bytes32 serialHash, string productName, uint64 endDate, address issuer, bool valid)",
  "event WarrantyIssued(uint256 indexed tokenId, address indexed shop, address indexed buyer, bytes32 serialHash)",
];
