// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "@openzeppelin/contracts/token/ERC721/ERC721.sol";
import "@openzeppelin/contracts/token/ERC721/extensions/ERC721Enumerable.sol";
import "@openzeppelin/contracts/access/Ownable.sol";

/// Blockchain-based digital warranties – Group 5
/// OWNER: Person 4. The function names and parameters below are agreed with
/// the whole team. Do NOT rename them – the web app and the tests use them.
/// Replace every "TODO Person 4" with the real logic.
contract WarrantyNFT is ERC721, ERC721Enumerable, Ownable {
    struct Warranty {
        bytes32 serialHash;   // keccak256 of the product serial number (never the serial itself)
        string productName;
        uint64 endDate;       // unix timestamp in seconds
        address issuer;       // the shop that issued the warranty
    }

    mapping(uint256 => Warranty) private _warranties;   // tokenId => warranty
    mapping(bytes32 => uint256) private _tokenBySerial;  // serialHash => tokenId (0 = none)
    mapping(address => bool) public isShop;              // approved shops
    uint256 private _nextTokenId = 1;

    event ShopRegistered(address indexed shop);
    event ShopRemoved(address indexed shop);
    event WarrantyIssued(uint256 indexed tokenId, address indexed shop, address indexed buyer, bytes32 serialHash);

    constructor() ERC721("Digital Warranty", "WRNTY") Ownable(msg.sender) {}

    // ---------- Admin (registry administrator = contract owner) ----------

    function registerShop(address shop) external onlyOwner {
        // TODO Person 4: mark the shop as approved and emit ShopRegistered
        shop; revert("TODO Person 4: registerShop");
    }

    function removeShop(address shop) external onlyOwner {
        // TODO Person 4: remove approval and emit ShopRemoved
        shop; revert("TODO Person 4: removeShop");
    }

    // ---------- Shop ----------

    /// Only an approved shop. One warranty per serial number. Returns the new tokenId.
    function mintWarranty(address buyer, bytes32 serialHash, string calldata productName, uint64 endDate)
        external
        returns (uint256)
    {
        // TODO Person 4:
        // - require the caller is an approved shop
        // - require serialHash has no warranty yet, endDate is in the future
        // - store the Warranty, map serialHash => tokenId, _safeMint to buyer
        // - emit WarrantyIssued and return the tokenId
        buyer; serialHash; productName; endDate;
        revert("TODO Person 4: mintWarranty");
    }

    // Transfer = standard ERC-721 transferFrom / safeTransferFrom (already provided, owner only).

    // ---------- Read functions (free, used by repair services and the buyer page) ----------

    /// For the repair service page.
    function checkWarranty(bytes32 serialHash)
        external
        view
        returns (address issuer, address owner, uint64 endDate, bool valid)
    {
        // TODO Person 4: look up the token by serialHash (revert if none) and return
        // issuer, current owner (ownerOf), endDate and valid = block.timestamp <= endDate
        serialHash;
        revert("TODO Person 4: checkWarranty");
    }

    /// For the buyer page: all tokenIds owned by an address.
    function warrantiesOf(address owner) external view returns (uint256[] memory) {
        // TODO Person 4: use balanceOf + tokenOfOwnerByIndex
        owner;
        revert("TODO Person 4: warrantiesOf");
    }

    /// For the buyer page: details of one warranty.
    function getWarranty(uint256 tokenId)
        external
        view
        returns (bytes32 serialHash, string memory productName, uint64 endDate, address issuer, bool valid)
    {
        // TODO Person 4: return the stored Warranty (revert if tokenId does not exist)
        tokenId;
        revert("TODO Person 4: getWarranty");
    }

    // ---------- Required by OpenZeppelin v5 when combining ERC721 + ERC721Enumerable (leave as is) ----------

    function _update(address to, uint256 tokenId, address auth)
        internal
        override(ERC721, ERC721Enumerable)
        returns (address)
    {
        return super._update(to, tokenId, auth);
    }

    function _increaseBalance(address account, uint128 value) internal override(ERC721, ERC721Enumerable) {
        super._increaseBalance(account, value);
    }

    function supportsInterface(bytes4 interfaceId) public view override(ERC721, ERC721Enumerable) returns (bool) {
        return super.supportsInterface(interfaceId);
    }
}
