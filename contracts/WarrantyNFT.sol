// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "@openzeppelin/contracts/token/ERC721/ERC721.sol";
import "@openzeppelin/contracts/token/ERC721/extensions/ERC721Enumerable.sol";
import "@openzeppelin/contracts/access/Ownable.sol";
import "@openzeppelin/contracts/access/Ownable2Step.sol";
import "@openzeppelin/contracts/utils/Pausable.sol";
import "@openzeppelin/contracts/utils/Base64.sol";
import "@openzeppelin/contracts/utils/Strings.sol";

/**
 * @title  WarrantyNFT – blockchain-based digital warranties (Group 5)
 * @notice Every product warranty is an ERC-721 token.
 *         - The registry admin (contract owner) decides which shops may issue warranties.
 *         - An approved shop issues a warranty to the buyer's wallet at the moment of sale.
 *         - The owner can transfer the warranty together with the product (resale).
 *         - Anyone, e.g. a repair service, can check a warranty for free by serial number.
 *
 * @dev Design decisions:
 *  - Privacy (GDPR): only the keccak256 hash of the serial number is stored, never the serial
 *    number itself and never personal data such as names or receipts.
 *  - One warranty per serial number, so the same product cannot get two warranties.
 *  - Blocking a shop stops NEW warranties only. Warranties it already issued stay valid,
 *    because the buyer did nothing wrong.
 *  - A shop can void its own warranty within 24 hours if it made a mistake (for example a
 *    mistyped buyer address), but only before the warranty has been transferred.
 *  - The admin role is handed over in two steps (Ownable2Step) and cannot be renounced, so
 *    the registry can never end up without an admin by accident.
 *  - The admin can pause new issuing in an emergency. Checks and transfers keep working.
 *
 *  The function names used by the web app and the tests are agreed with the team and must
 *  not be renamed: registerShop, removeShop, isShop, mintWarranty, transferFrom,
 *  checkWarranty, warrantiesOf, getWarranty.
 */
contract WarrantyNFT is ERC721, ERC721Enumerable, Ownable2Step, Pausable {
    using Strings for uint256;

    // =========================================================================
    // Constants
    // =========================================================================

    /// @notice Longest allowed product name and shop name, in bytes (limits storage cost).
    uint256 public constant MAX_NAME_LENGTH = 64;

    /// @notice Longest allowed warranty period. Catches typos such as the year 3026 instead of 2026.
    uint256 public constant MAX_WARRANTY_DURATION = 10 * 365 days;

    /// @notice How long after issuing the shop may still void a warranty it issued by mistake.
    uint256 public constant VOID_WINDOW = 1 days;

    // =========================================================================
    // Storage
    // =========================================================================

    struct Warranty {
        bytes32 serialHash;     // keccak256 of the product serial number
        address issuer;         // the shop that issued the warranty (msg.sender at minting)
        uint64 endDate;         // unix timestamp in seconds, the last moment the warranty is valid
        uint32 transferCount;   // how many times the warranty changed owner (resales)
        uint64 issuedAt;        // unix timestamp of issuing
        string productName;     // e.g. "Laptop X15" – product data only, no personal data
    }

    struct ShopInfo {
        bool approved;          // may issue new warranties right now
        bool known;             // has ever been registered (used for the shop list)
        uint64 registeredAt;    // when the shop was last approved
        uint32 warrantiesIssued;// how many warranties this shop has issued in total
        string name;            // optional display name, e.g. "Elkor Riga"
    }

    /// @dev Everything the web app may want to show about one warranty, returned in one call.
    struct WarrantyView {
        uint256 tokenId;
        bytes32 serialHash;
        string productName;
        address issuer;
        string issuerName;
        bool issuerApproved;    // false if the issuing shop has been blocked since
        address owner;
        uint64 issuedAt;
        uint64 endDate;
        uint32 transferCount;
        bool valid;
    }

    mapping(uint256 => Warranty) private _warranties;    // tokenId => warranty
    mapping(bytes32 => uint256) private _tokenBySerial;   // serialHash => tokenId (0 = none)
    mapping(address => ShopInfo) private _shops;          // shop wallet => shop info
    address[] private _shopList;                          // every shop ever registered
    uint256 private _nextTokenId = 1;                     // starts at 1, so 0 means "no warranty"

    // =========================================================================
    // Events
    // =========================================================================

    event ShopRegistered(address indexed shop, string name);
    event ShopRemoved(address indexed shop);
    event ShopNameUpdated(address indexed shop, string name);
    event WarrantyIssued(uint256 indexed tokenId, address indexed shop, address indexed buyer, bytes32 serialHash);
    event WarrantyVoided(uint256 indexed tokenId, address indexed shop, bytes32 serialHash);
    // Transfers are recorded by the standard ERC-721 Transfer event.

    // =========================================================================
    // Errors (readable names, shown by the web app)
    // =========================================================================

    error InvalidAddress();
    error AlreadyRegistered(address shop);
    error NotRegistered(address shop);
    error NotApprovedShop(address caller);
    error BuyerCannotBeIssuer();
    error EmptySerial();
    error EmptyProductName();
    error NameTooLong(uint256 length, uint256 maxLength);
    error InvalidCharacterInName();
    error EndDateNotInFuture(uint64 endDate);
    error WarrantyPeriodTooLong(uint64 endDate, uint256 latestAllowed);
    error SerialAlreadyHasWarranty(bytes32 serialHash, uint256 existingTokenId);
    error NoWarrantyForSerial(bytes32 serialHash);
    error NotIssuer(address caller, address issuer);
    error VoidWindowClosed(uint256 tokenId);
    error AlreadyTransferred(uint256 tokenId);
    error RenounceDisabled();

    // =========================================================================
    // Constructor
    // =========================================================================

    /// @notice The wallet that deploys the contract becomes the registry admin.
    constructor() ERC721("Digital Warranty", "WRNTY") Ownable(msg.sender) {}

    // =========================================================================
    // Admin: shop registry
    // =========================================================================

    /// @notice Approve a shop so it can issue warranties (agreed function, no name).
    function registerShop(address shop) external onlyOwner {
        _registerShop(shop, "");
    }

    /// @notice Approve a shop and give it a display name, e.g. "Elkor Riga".
    function registerShopWithName(address shop, string calldata name) external onlyOwner {
        _registerShop(shop, name);
    }

    /// @notice Block a shop from issuing NEW warranties. Warranties it already issued stay valid.
    function removeShop(address shop) external onlyOwner {
        ShopInfo storage info = _shops[shop];
        if (!info.approved) revert NotRegistered(shop);
        info.approved = false;
        emit ShopRemoved(shop);
    }

    /// @notice Change the display name of a registered (or previously registered) shop.
    function updateShopName(address shop, string calldata name) external onlyOwner {
        ShopInfo storage info = _shops[shop];
        if (!info.known) revert NotRegistered(shop);
        _checkName(name, false);
        info.name = name;
        emit ShopNameUpdated(shop, name);
    }

    /// @notice Emergency stop for issuing new warranties. Checking and transferring keep working.
    function pause() external onlyOwner {
        _pause();
    }

    /// @notice Allow issuing again after an emergency stop.
    function unpause() external onlyOwner {
        _unpause();
    }

    /// @notice Disabled: the registry must always have an admin. Use transferOwnership + acceptOwnership.
    function renounceOwnership() public view override onlyOwner {
        revert RenounceDisabled();
    }

    // =========================================================================
    // Shop: issuing and voiding warranties
    // =========================================================================

    /**
     * @notice Issue a warranty token to the buyer. Only an approved shop, only while not paused.
     * @param buyer       the buyer's wallet address (receives the token)
     * @param serialHash  keccak256 of the product serial number (made in the web app)
     * @param productName product name, 1–64 bytes, no quotes, backslashes or control characters
     * @param endDate     last valid moment as a unix timestamp; in the future, at most 10 years ahead
     * @return tokenId    the id of the new warranty token
     */
    function mintWarranty(address buyer, bytes32 serialHash, string calldata productName, uint64 endDate)
        external
        whenNotPaused
        returns (uint256 tokenId)
    {
        // --- checks ---
        if (!_shops[msg.sender].approved) revert NotApprovedShop(msg.sender);
        if (buyer == address(0)) revert InvalidAddress();
        if (buyer == msg.sender) revert BuyerCannotBeIssuer(); // a shop cannot give itself warranties
        if (serialHash == bytes32(0)) revert EmptySerial();
        _checkName(productName, true);
        if (endDate <= block.timestamp) revert EndDateNotInFuture(endDate);
        uint256 latestAllowed = block.timestamp + MAX_WARRANTY_DURATION;
        if (endDate > latestAllowed) revert WarrantyPeriodTooLong(endDate, latestAllowed);
        uint256 existing = _tokenBySerial[serialHash];
        if (existing != 0) revert SerialAlreadyHasWarranty(serialHash, existing);

        // --- effects (all state is written before the token is sent: no re-entrancy window) ---
        tokenId = _nextTokenId++;
        _warranties[tokenId] = Warranty({
            serialHash: serialHash,
            issuer: msg.sender,
            endDate: endDate,
            transferCount: 0,
            issuedAt: uint64(block.timestamp),
            productName: productName
        });
        _tokenBySerial[serialHash] = tokenId;
        _shops[msg.sender].warrantiesIssued += 1;

        // --- interaction ---
        // _safeMint refuses smart-contract wallets that cannot hold ERC-721 tokens,
        // so a warranty can never get stuck in a contract that cannot move it.
        _safeMint(buyer, tokenId);
        emit WarrantyIssued(tokenId, msg.sender, buyer, serialHash);
    }

    /**
     * @notice Cancel a warranty issued by mistake (e.g. wrong buyer address or wrong serial).
     *         Only the issuing shop, only while it is still approved, only within 24 hours of
     *         issuing and only before the warranty has been transferred. The serial number can
     *         then be issued again.
     */
    function voidWarranty(uint256 tokenId) external {
        _requireOwned(tokenId); // reverts ERC721NonexistentToken if it does not exist
        Warranty storage w = _warranties[tokenId];
        if (msg.sender != w.issuer) revert NotIssuer(msg.sender, w.issuer);
        if (!_shops[msg.sender].approved) revert NotApprovedShop(msg.sender);
        if (block.timestamp > w.issuedAt + VOID_WINDOW) revert VoidWindowClosed(tokenId);
        if (w.transferCount != 0) revert AlreadyTransferred(tokenId);

        bytes32 serialHash = w.serialHash;
        delete _tokenBySerial[serialHash];
        delete _warranties[tokenId];
        _burn(tokenId);
        emit WarrantyVoided(tokenId, msg.sender, serialHash);
    }

    // Transfer = standard ERC-721 transferFrom / safeTransferFrom (inherited).
    // Only the current owner, or an address the owner approved, can transfer.
    // The warranty keeps its original end date and issuer after a transfer.
    // Transferring an expired warranty is allowed (the product is still resold), it just stays expired.

    // =========================================================================
    // Read functions (free – no transaction, no fee)
    // =========================================================================

    /// @notice Is this wallet an approved shop right now?
    function isShop(address shop) external view returns (bool) {
        return _shops[shop].approved;
    }

    /// @notice For repair services: check a warranty by the hash of the serial number.
    /// @dev Reverts NoWarrantyForSerial if no warranty exists, so "not found" is never confused with an error.
    function checkWarranty(bytes32 serialHash)
        external
        view
        returns (address issuer, address owner, uint64 endDate, bool valid)
    {
        uint256 tokenId = _tokenBySerial[serialHash];
        if (tokenId == 0) revert NoWarrantyForSerial(serialHash);
        Warranty storage w = _warranties[tokenId];
        return (w.issuer, ownerOf(tokenId), w.endDate, _isValid(w));
    }

    /// @notice For the buyer page: all warranty tokenIds owned by an address.
    function warrantiesOf(address owner) external view returns (uint256[] memory ids) {
        uint256 count = balanceOf(owner); // reverts ERC721InvalidOwner for the zero address
        ids = new uint256[](count);
        for (uint256 i = 0; i < count; i++) {
            ids[i] = tokenOfOwnerByIndex(owner, i);
        }
    }

    /// @notice For the buyer page: details of one warranty.
    function getWarranty(uint256 tokenId)
        external
        view
        returns (bytes32 serialHash, string memory productName, uint64 endDate, address issuer, bool valid)
    {
        _requireOwned(tokenId);
        Warranty storage w = _warranties[tokenId];
        return (w.serialHash, w.productName, w.endDate, w.issuer, _isValid(w));
    }

    /// @notice Everything about one warranty in a single call (shop name, owner, resale count, ...).
    function warrantyDetails(uint256 tokenId) public view returns (WarrantyView memory v) {
        address currentOwner = _requireOwned(tokenId);
        Warranty storage w = _warranties[tokenId];
        ShopInfo storage shop = _shops[w.issuer];
        v = WarrantyView({
            tokenId: tokenId,
            serialHash: w.serialHash,
            productName: w.productName,
            issuer: w.issuer,
            issuerName: shop.name,
            issuerApproved: shop.approved,
            owner: currentOwner,
            issuedAt: w.issuedAt,
            endDate: w.endDate,
            transferCount: w.transferCount,
            valid: _isValid(w)
        });
    }

    /// @notice Same as warrantyDetails, but looked up by serial hash (for the repair service).
    function warrantyDetailsBySerial(bytes32 serialHash) external view returns (WarrantyView memory) {
        uint256 tokenId = _tokenBySerial[serialHash];
        if (tokenId == 0) revert NoWarrantyForSerial(serialHash);
        return warrantyDetails(tokenId);
    }

    /// @notice The tokenId for a serial hash, or 0 if there is no warranty. Never reverts.
    function tokenIdOfSerial(bytes32 serialHash) external view returns (uint256) {
        return _tokenBySerial[serialHash];
    }

    /// @notice Information about a shop. All zero/empty for a wallet that was never registered.
    function shopInfo(address shop)
        external
        view
        returns (bool approved, string memory name, uint64 registeredAt, uint32 warrantiesIssued)
    {
        ShopInfo storage info = _shops[shop];
        return (info.approved, info.name, info.registeredAt, info.warrantiesIssued);
    }

    /// @notice Every shop wallet ever registered (approved or blocked). Use isShop to see which are approved.
    function getShops() external view returns (address[] memory) {
        return _shopList;
    }

    /**
     * @notice Metadata so wallets such as MetaMask can show the warranty nicely.
     *         Built on-chain as JSON (base64), no external server needed.
     */
    function tokenURI(uint256 tokenId) public view override returns (string memory) {
        _requireOwned(tokenId);
        Warranty storage w = _warranties[tokenId];
        string memory status = _isValid(w) ? "Valid" : "Expired";
        bytes memory json = abi.encodePacked(
            '{"name":"Warranty #', tokenId.toString(),
            '","description":"Digital product warranty for ', w.productName,
            '. Valid until the end date shown below.","attributes":[',
            '{"trait_type":"Product","value":"', w.productName, '"},',
            '{"trait_type":"Status","value":"', status, '"},',
            '{"trait_type":"Valid until","display_type":"date","value":', uint256(w.endDate).toString(), "},",
            '{"trait_type":"Resales","display_type":"number","value":', uint256(w.transferCount).toString(), "}]}"
        );
        return string.concat("data:application/json;base64,", Base64.encode(json));
    }

    // =========================================================================
    // Internal helpers
    // =========================================================================

    function _registerShop(address shop, string memory name) internal {
        if (shop == address(0)) revert InvalidAddress();
        if (shop == address(this)) revert InvalidAddress();
        ShopInfo storage info = _shops[shop];
        if (info.approved) revert AlreadyRegistered(shop);
        _checkName(name, false);

        if (!info.known) {
            info.known = true;
            _shopList.push(shop);
        }
        info.approved = true;
        info.registeredAt = uint64(block.timestamp);
        // Registering a previously blocked shop again without a name keeps its old name.
        if (bytes(name).length != 0) info.name = name;
        emit ShopRegistered(shop, info.name);
    }

    /// @dev Names are put into the JSON metadata, so characters that would break JSON are refused.
    function _checkName(string memory name, bool required) internal pure {
        bytes memory b = bytes(name);
        if (b.length == 0) {
            if (required) revert EmptyProductName();
            return;
        }
        if (b.length > MAX_NAME_LENGTH) revert NameTooLong(b.length, MAX_NAME_LENGTH);
        for (uint256 i = 0; i < b.length; i++) {
            bytes1 c = b[i];
            if (c < 0x20 || c == 0x22 || c == 0x5c || c == 0x7f) revert InvalidCharacterInName(); // control, " and \
        }
    }

    /// @dev Valid until and including the end date.
    function _isValid(Warranty storage w) internal view returns (bool) {
        return block.timestamp <= w.endDate;
    }

    // =========================================================================
    // Required by OpenZeppelin v5 when combining ERC721 + ERC721Enumerable
    // =========================================================================

    /// @dev Called on every mint, transfer and burn. Counts real transfers (owner to owner).
    function _update(address to, uint256 tokenId, address auth)
        internal
        override(ERC721, ERC721Enumerable)
        returns (address from)
    {
        from = super._update(to, tokenId, auth);
        if (from != address(0) && to != address(0)) {
            _warranties[tokenId].transferCount += 1;
        }
    }

    function _increaseBalance(address account, uint128 value) internal override(ERC721, ERC721Enumerable) {
        super._increaseBalance(account, value);
    }

    function supportsInterface(bytes4 interfaceId) public view override(ERC721, ERC721Enumerable) returns (bool) {
        return super.supportsInterface(interfaceId);
    }
}
