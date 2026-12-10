// Run all tests:        npm test
// Run one group only:   npx hardhat test --grep "Transfers"
// Coverage report:      npm run coverage   (opens coverage/index.html)
//
// Every test starts from a fresh contract (loadFixture), so tests never depend on each other.
// Wallets used in the tests:
//   admin    – deploys the contract, manages the shop registry
//   shop     – an approved shop (registered in the fixture as "Elkor Riga")
//   shop2    – a second shop, not registered unless a test does it
//   buyer    – the first owner of a warranty
//   newOwner – the person who buys the product second-hand
//   stranger – anyone else (repair service, attacker, ...)
const { expect } = require("chai");
const hre = require("hardhat");
const { ethers } = hre;
const { time, loadFixture } = require("@nomicfoundation/hardhat-network-helpers");
const { anyValue } = require("@nomicfoundation/hardhat-chai-matchers/withArgs");

const DAY = 24 * 60 * 60;
const YEAR = 365 * DAY;
const serialHash = ethers.id("SN-12345"); // keccak256 of the serial number, made in the web app

// ---------------------------------------------------------------------------
// Fixtures and helpers
// ---------------------------------------------------------------------------

async function deployFixture() {
  const [admin, shop, shop2, buyer, newOwner, stranger] = await ethers.getSigners();
  const Factory = await ethers.getContractFactory("WarrantyNFT");
  const contract = await Factory.deploy();
  await contract.waitForDeployment();
  return { contract, admin, shop, shop2, buyer, newOwner, stranger };
}

/** Deployed contract + one approved shop. */
async function shopFixture() {
  const f = await deployFixture();
  await f.contract.connect(f.admin).registerShopWithName(f.shop.address, "Elkor Riga");
  return f;
}

/** Deployed contract + approved shop + one 2-year warranty (token #1) owned by the buyer. */
async function issuedFixture() {
  const f = await shopFixture();
  const endDate = (await time.latest()) + 2 * YEAR;
  await f.contract.connect(f.shop).mintWarranty(f.buyer.address, serialHash, "Laptop X15", endDate);
  return { ...f, tokenId: 1n, endDate };
}

/** End date `seconds` from now (the next block will be ~1 second later). */
async function inFuture(seconds) {
  return (await time.latest()) + seconds;
}

/** Decodes the on-chain metadata (data:application/json;base64,...) into an object. */
function decodeTokenURI(uri) {
  const prefix = "data:application/json;base64,";
  expect(uri.startsWith(prefix)).to.equal(true);
  return JSON.parse(Buffer.from(uri.slice(prefix.length), "base64").toString("utf8"));
}

// ===========================================================================
// 1. The tests agreed in the plan (same names as in the starter file)
// ===========================================================================

describe("WarrantyNFT", function () {
  describe("Agreed tests", function () {
    it("admin can register a shop", async function () {
      const { contract, admin, shop } = await loadFixture(deployFixture);
      await contract.connect(admin).registerShop(shop.address);
      expect(await contract.isShop(shop.address)).to.equal(true);
    });

    it("a non-admin cannot register a shop", async function () {
      const { contract, shop, stranger } = await loadFixture(deployFixture);
      await expect(contract.connect(stranger).registerShop(stranger.address))
        .to.be.revertedWithCustomError(contract, "OwnableUnauthorizedAccount")
        .withArgs(stranger.address);
      // A registered shop is not an admin either.
      await expect(contract.connect(shop).registerShop(shop.address)).to.be.revertedWithCustomError(
        contract,
        "OwnableUnauthorizedAccount"
      );
      expect(await contract.isShop(stranger.address)).to.equal(false);
    });

    it("an approved shop can issue a warranty to a buyer", async function () {
      const { contract, shop, buyer } = await loadFixture(shopFixture);
      const endDate = await inFuture(2 * YEAR);
      await expect(contract.connect(shop).mintWarranty(buyer.address, serialHash, "Laptop X15", endDate))
        .to.emit(contract, "WarrantyIssued")
        .withArgs(1n, shop.address, buyer.address, serialHash)
        .and.to.emit(contract, "Transfer")
        .withArgs(ethers.ZeroAddress, buyer.address, 1n);

      expect(await contract.ownerOf(1n)).to.equal(buyer.address);
      expect(await contract.balanceOf(buyer.address)).to.equal(1n);
      const w = await contract.getWarranty(1n);
      expect(w.serialHash).to.equal(serialHash);
      expect(w.productName).to.equal("Laptop X15");
      expect(w.endDate).to.equal(BigInt(endDate));
      expect(w.issuer).to.equal(shop.address);
      expect(w.valid).to.equal(true);
    });

    it("an unregistered shop is blocked from issuing", async function () {
      const { contract, shop2, buyer } = await loadFixture(shopFixture);
      await expect(
        contract.connect(shop2).mintWarranty(buyer.address, serialHash, "Laptop X15", await inFuture(YEAR))
      )
        .to.be.revertedWithCustomError(contract, "NotApprovedShop")
        .withArgs(shop2.address);
      expect(await contract.totalSupply()).to.equal(0n);
    });

    it("the same serial number cannot get two warranties", async function () {
      const { contract, admin, shop, shop2, buyer, stranger } = await loadFixture(issuedFixture);
      // Same shop again
      await expect(
        contract.connect(shop).mintWarranty(stranger.address, serialHash, "Laptop X15", await inFuture(YEAR))
      )
        .to.be.revertedWithCustomError(contract, "SerialAlreadyHasWarranty")
        .withArgs(serialHash, 1n);
      // Another shop cannot do it either
      await contract.connect(admin).registerShop(shop2.address);
      await expect(
        contract.connect(shop2).mintWarranty(buyer.address, serialHash, "Other name", await inFuture(YEAR))
      ).to.be.revertedWithCustomError(contract, "SerialAlreadyHasWarranty");
      expect(await contract.totalSupply()).to.equal(1n);
    });

    it("checkWarranty shows valid before the end date", async function () {
      const { contract, shop, buyer, endDate } = await loadFixture(issuedFixture);
      const [issuer, owner, end, valid] = await contract.checkWarranty(serialHash);
      expect(issuer).to.equal(shop.address);
      expect(owner).to.equal(buyer.address);
      expect(end).to.equal(BigInt(endDate));
      expect(valid).to.equal(true);
    });

    it("checkWarranty shows expired after the end date", async function () {
      const { contract, endDate } = await loadFixture(issuedFixture);
      await time.increaseTo(endDate + 1);
      const [, , , valid] = await contract.checkWarranty(serialHash);
      expect(valid).to.equal(false);
      expect((await contract.getWarranty(1n)).valid).to.equal(false);
    });

    it("the owner can transfer the warranty and checkWarranty shows the new owner", async function () {
      const { contract, shop, buyer, newOwner, endDate } = await loadFixture(issuedFixture);
      await expect(contract.connect(buyer).transferFrom(buyer.address, newOwner.address, 1n))
        .to.emit(contract, "Transfer")
        .withArgs(buyer.address, newOwner.address, 1n);
      const [issuer, owner, end, valid] = await contract.checkWarranty(serialHash);
      expect(owner).to.equal(newOwner.address);
      // The warranty itself does not change with the owner.
      expect(issuer).to.equal(shop.address);
      expect(end).to.equal(BigInt(endDate));
      expect(valid).to.equal(true);
    });

    it("only the owner can transfer the warranty", async function () {
      const { contract, shop, buyer, stranger } = await loadFixture(issuedFixture);
      await expect(contract.connect(stranger).transferFrom(buyer.address, stranger.address, 1n))
        .to.be.revertedWithCustomError(contract, "ERC721InsufficientApproval")
        .withArgs(stranger.address, 1n);
      // Not even the shop that issued it
      await expect(
        contract.connect(shop).transferFrom(buyer.address, shop.address, 1n)
      ).to.be.revertedWithCustomError(contract, "ERC721InsufficientApproval");
      // Not even the admin
      const [admin] = await ethers.getSigners();
      await expect(
        contract.connect(admin).transferFrom(buyer.address, admin.address, 1n)
      ).to.be.revertedWithCustomError(contract, "ERC721InsufficientApproval");
      expect(await contract.ownerOf(1n)).to.equal(buyer.address);
    });

    it("warrantiesOf lists the buyer's warranties", async function () {
      const { contract, shop, buyer, newOwner } = await loadFixture(issuedFixture);
      await contract.connect(shop).mintWarranty(buyer.address, ethers.id("SN-2"), "Phone", await inFuture(YEAR));
      await contract.connect(shop).mintWarranty(newOwner.address, ethers.id("SN-3"), "TV", await inFuture(YEAR));
      expect(await contract.warrantiesOf(buyer.address)).to.deep.equal([1n, 2n]);
      expect(await contract.warrantiesOf(newOwner.address)).to.deep.equal([3n]);
    });

    it("measure gas: mint and transfer", async function () {
      const { contract, admin, shop, shop2, buyer, newOwner } = await loadFixture(deployFixture);
      const gasOf = async (txPromise) => (await (await txPromise).wait()).gasUsed;

      const deployGas = (await contract.deploymentTransaction().wait()).gasUsed;
      const registerGas = await gasOf(contract.connect(admin).registerShop(shop.address));
      const registerNamedGas = await gasOf(contract.connect(admin).registerShopWithName(shop2.address, "Elkor Riga"));
      const mintGas = await gasOf(
        contract.connect(shop).mintWarranty(buyer.address, serialHash, "Laptop X15", await inFuture(2 * YEAR))
      );
      const transferGas = await gasOf(contract.connect(buyer).transferFrom(buyer.address, newOwner.address, 1n));
      await contract.connect(shop).mintWarranty(buyer.address, ethers.id("SN-V"), "Phone", await inFuture(YEAR));
      const voidGas = await gasOf(contract.connect(shop).voidWarranty(2n));
      const removeGas = await gasOf(contract.connect(admin).removeShop(shop2.address));

      // Reading (checkWarranty) is free: it is a call, not a transaction. estimateGas shows
      // what it WOULD cost if it were sent as a transaction.
      const checkGas = await contract.checkWarranty.estimateGas(serialHash);

      const table = {
        "deploy contract": deployGas,
        registerShop: registerGas,
        "registerShopWithName": registerNamedGas,
        mintWarranty: mintGas,
        "transferFrom (resale)": transferGas,
        voidWarranty: voidGas,
        removeShop: removeGas,
        "checkWarranty (free call)": checkGas,
      };
      console.log("\n      Gas used (copy into the paper, scripts/measure.js gives fees in EUR):");
      for (const [name, gas] of Object.entries(table)) console.log(`        ${name.padEnd(28)} ${gas}`);

      // Upper limits so a later change that makes the contract much more expensive is noticed.
      // (Skipped during "npm run coverage": the coverage tool adds code, which costs extra gas.)
      if (hre.__SOLIDITY_COVERAGE_RUNNING) return;
      expect(mintGas).to.be.lessThan(350_000n);
      expect(transferGas).to.be.lessThan(120_000n);
      expect(registerGas).to.be.lessThan(150_000n);
      expect(deployGas).to.be.lessThan(4_000_000n);
    });
  });

  // =========================================================================
  // 2. Deployment
  // =========================================================================

  describe("Deployment", function () {
    it("sets the deployer as admin, with the right name, symbol and limits", async function () {
      const { contract, admin } = await loadFixture(deployFixture);
      expect(await contract.owner()).to.equal(admin.address);
      expect(await contract.name()).to.equal("Digital Warranty");
      expect(await contract.symbol()).to.equal("WRNTY");
      expect(await contract.MAX_NAME_LENGTH()).to.equal(64n);
      expect(await contract.MAX_WARRANTY_DURATION()).to.equal(BigInt(10 * YEAR));
      expect(await contract.VOID_WINDOW()).to.equal(BigInt(DAY));
    });

    it("starts empty and not paused", async function () {
      const { contract, admin } = await loadFixture(deployFixture);
      expect(await contract.totalSupply()).to.equal(0n);
      expect(await contract.getShops()).to.deep.equal([]);
      expect(await contract.paused()).to.equal(false);
      expect(await contract.isShop(admin.address)).to.equal(false); // the admin is not a shop
    });

    it("supports the ERC-721, ERC-721 Enumerable and ERC-165 interfaces", async function () {
      const { contract } = await loadFixture(deployFixture);
      expect(await contract.supportsInterface("0x80ac58cd")).to.equal(true); // ERC-721
      expect(await contract.supportsInterface("0x780e9d63")).to.equal(true); // ERC-721 Enumerable
      expect(await contract.supportsInterface("0x5b5e139f")).to.equal(true); // ERC-721 Metadata
      expect(await contract.supportsInterface("0x01ffc9a7")).to.equal(true); // ERC-165
      expect(await contract.supportsInterface("0xffffffff")).to.equal(false);
    });
  });

  // =========================================================================
  // 3. Shop registry (admin)
  // =========================================================================

  describe("Shop registry", function () {
    it("registerShop emits ShopRegistered and stores the shop info", async function () {
      const { contract, admin, shop } = await loadFixture(deployFixture);
      await expect(contract.connect(admin).registerShop(shop.address))
        .to.emit(contract, "ShopRegistered")
        .withArgs(shop.address, "");
      const info = await contract.shopInfo(shop.address);
      expect(info.approved).to.equal(true);
      expect(info.name).to.equal("");
      expect(info.registeredAt).to.equal(BigInt(await time.latest()));
      expect(info.warrantiesIssued).to.equal(0n);
      expect(await contract.getShops()).to.deep.equal([shop.address]);
    });

    it("registerShopWithName stores the display name", async function () {
      const { contract, shop } = await loadFixture(shopFixture);
      expect((await contract.shopInfo(shop.address)).name).to.equal("Elkor Riga");
    });

    it("cannot register the zero address or the contract itself", async function () {
      const { contract, admin } = await loadFixture(deployFixture);
      await expect(contract.connect(admin).registerShop(ethers.ZeroAddress)).to.be.revertedWithCustomError(
        contract,
        "InvalidAddress"
      );
      await expect(
        contract.connect(admin).registerShop(await contract.getAddress())
      ).to.be.revertedWithCustomError(contract, "InvalidAddress");
    });

    it("cannot register the same shop twice", async function () {
      const { contract, admin, shop } = await loadFixture(shopFixture);
      await expect(contract.connect(admin).registerShop(shop.address))
        .to.be.revertedWithCustomError(contract, "AlreadyRegistered")
        .withArgs(shop.address);
    });

    it("removeShop blocks the shop and emits ShopRemoved", async function () {
      const { contract, admin, shop, buyer } = await loadFixture(shopFixture);
      await expect(contract.connect(admin).removeShop(shop.address))
        .to.emit(contract, "ShopRemoved")
        .withArgs(shop.address);
      expect(await contract.isShop(shop.address)).to.equal(false);
      await expect(
        contract.connect(shop).mintWarranty(buyer.address, serialHash, "Laptop X15", await inFuture(YEAR))
      ).to.be.revertedWithCustomError(contract, "NotApprovedShop");
    });

    it("removeShop fails for a wallet that is not an approved shop", async function () {
      const { contract, admin, shop, stranger } = await loadFixture(shopFixture);
      await expect(contract.connect(admin).removeShop(stranger.address))
        .to.be.revertedWithCustomError(contract, "NotRegistered")
        .withArgs(stranger.address);
      await contract.connect(admin).removeShop(shop.address);
      // Blocking twice is also refused
      await expect(contract.connect(admin).removeShop(shop.address)).to.be.revertedWithCustomError(
        contract,
        "NotRegistered"
      );
    });

    it("only the admin can remove a shop, rename it, pause or unpause", async function () {
      const { contract, shop, stranger } = await loadFixture(shopFixture);
      const err = "OwnableUnauthorizedAccount";
      await expect(contract.connect(stranger).removeShop(shop.address)).to.be.revertedWithCustomError(contract, err);
      await expect(contract.connect(shop).removeShop(shop.address)).to.be.revertedWithCustomError(contract, err);
      await expect(contract.connect(stranger).registerShopWithName(stranger.address, "Fake")).to.be.revertedWithCustomError(contract, err);
      await expect(contract.connect(shop).updateShopName(shop.address, "New")).to.be.revertedWithCustomError(contract, err);
      await expect(contract.connect(stranger).pause()).to.be.revertedWithCustomError(contract, err);
      await expect(contract.connect(stranger).unpause()).to.be.revertedWithCustomError(contract, err);
    });

    it("a blocked shop can be registered again, keeping its name and not duplicated in the list", async function () {
      const { contract, admin, shop } = await loadFixture(shopFixture);
      await contract.connect(admin).removeShop(shop.address);
      await expect(contract.connect(admin).registerShop(shop.address))
        .to.emit(contract, "ShopRegistered")
        .withArgs(shop.address, "Elkor Riga");
      expect(await contract.isShop(shop.address)).to.equal(true);
      expect((await contract.shopInfo(shop.address)).name).to.equal("Elkor Riga");
      expect(await contract.getShops()).to.deep.equal([shop.address]);
    });

    it("registering again with a new name replaces the old name", async function () {
      const { contract, admin, shop } = await loadFixture(shopFixture);
      await contract.connect(admin).removeShop(shop.address);
      await contract.connect(admin).registerShopWithName(shop.address, "Elkor Jelgava");
      expect((await contract.shopInfo(shop.address)).name).to.equal("Elkor Jelgava");
    });

    it("getShops lists every shop ever registered, isShop shows which are approved", async function () {
      const { contract, admin, shop, shop2 } = await loadFixture(shopFixture);
      await contract.connect(admin).registerShop(shop2.address);
      await contract.connect(admin).removeShop(shop.address);
      expect(await contract.getShops()).to.deep.equal([shop.address, shop2.address]);
      expect(await contract.isShop(shop.address)).to.equal(false);
      expect(await contract.isShop(shop2.address)).to.equal(true);
    });

    it("updateShopName changes the name, also for a blocked shop", async function () {
      const { contract, admin, shop } = await loadFixture(shopFixture);
      await expect(contract.connect(admin).updateShopName(shop.address, "Elkor Alfa"))
        .to.emit(contract, "ShopNameUpdated")
        .withArgs(shop.address, "Elkor Alfa");
      await contract.connect(admin).removeShop(shop.address);
      await contract.connect(admin).updateShopName(shop.address, "Elkor (closed)");
      expect((await contract.shopInfo(shop.address)).name).to.equal("Elkor (closed)");
      // An empty name is allowed (removes the name)
      await contract.connect(admin).updateShopName(shop.address, "");
      expect((await contract.shopInfo(shop.address)).name).to.equal("");
    });

    it("updateShopName fails for a wallet that was never registered", async function () {
      const { contract, admin, stranger } = await loadFixture(shopFixture);
      await expect(contract.connect(admin).updateShopName(stranger.address, "Fake"))
        .to.be.revertedWithCustomError(contract, "NotRegistered")
        .withArgs(stranger.address);
    });

    it("shopInfo returns zeros for an unknown wallet", async function () {
      const { contract, stranger } = await loadFixture(deployFixture);
      const info = await contract.shopInfo(stranger.address);
      expect(info.approved).to.equal(false);
      expect(info.name).to.equal("");
      expect(info.registeredAt).to.equal(0n);
      expect(info.warrantiesIssued).to.equal(0n);
    });

    it("shop names follow the same rules as product names", async function () {
      const { contract, admin, shop2 } = await loadFixture(deployFixture);
      await expect(
        contract.connect(admin).registerShopWithName(shop2.address, "x".repeat(65))
      ).to.be.revertedWithCustomError(contract, "NameTooLong");
      await expect(
        contract.connect(admin).registerShopWithName(shop2.address, 'Shop "Best"')
      ).to.be.revertedWithCustomError(contract, "InvalidCharacterInName");
      // A failed registration leaves nothing behind
      expect(await contract.getShops()).to.deep.equal([]);
    });
  });

  // =========================================================================
  // 4. Issuing warranties – input checks
  // =========================================================================

  describe("Issuing – input checks", function () {
    it("rejects the zero address as buyer", async function () {
      const { contract, shop } = await loadFixture(shopFixture);
      await expect(
        contract.connect(shop).mintWarranty(ethers.ZeroAddress, serialHash, "Laptop X15", await inFuture(YEAR))
      ).to.be.revertedWithCustomError(contract, "InvalidAddress");
    });

    it("a shop cannot issue a warranty to its own wallet", async function () {
      const { contract, shop } = await loadFixture(shopFixture);
      await expect(
        contract.connect(shop).mintWarranty(shop.address, serialHash, "Laptop X15", await inFuture(YEAR))
      ).to.be.revertedWithCustomError(contract, "BuyerCannotBeIssuer");
    });

    it("a shop CAN issue to another shop or to the admin (they can be customers too)", async function () {
      const { contract, admin, shop, shop2 } = await loadFixture(shopFixture);
      await contract.connect(admin).registerShop(shop2.address);
      await contract.connect(shop).mintWarranty(shop2.address, ethers.id("A"), "Tool", await inFuture(YEAR));
      await contract.connect(shop).mintWarranty(admin.address, ethers.id("B"), "Tool", await inFuture(YEAR));
      expect(await contract.ownerOf(1n)).to.equal(shop2.address);
      expect(await contract.ownerOf(2n)).to.equal(admin.address);
    });

    it("rejects a smart contract that cannot hold warranty tokens", async function () {
      const { contract, shop } = await loadFixture(shopFixture);
      // The WarrantyNFT contract itself has no onERC721Received, so it is a good example.
      const target = await contract.getAddress();
      await expect(contract.connect(shop).mintWarranty(target, serialHash, "Laptop X15", await inFuture(YEAR)))
        .to.be.revertedWithCustomError(contract, "ERC721InvalidReceiver")
        .withArgs(target);
      // Nothing was stored: the serial number is still free
      expect(await contract.tokenIdOfSerial(serialHash)).to.equal(0n);
    });

    it("rejects an empty serial hash", async function () {
      const { contract, shop, buyer } = await loadFixture(shopFixture);
      await expect(
        contract.connect(shop).mintWarranty(buyer.address, ethers.ZeroHash, "Laptop X15", await inFuture(YEAR))
      ).to.be.revertedWithCustomError(contract, "EmptySerial");
    });

    it("rejects an empty product name", async function () {
      const { contract, shop, buyer } = await loadFixture(shopFixture);
      await expect(
        contract.connect(shop).mintWarranty(buyer.address, serialHash, "", await inFuture(YEAR))
      ).to.be.revertedWithCustomError(contract, "EmptyProductName");
    });

    it("accepts a 64-byte product name and rejects 65 bytes", async function () {
      const { contract, shop, buyer } = await loadFixture(shopFixture);
      await contract.connect(shop).mintWarranty(buyer.address, ethers.id("A"), "x".repeat(64), await inFuture(YEAR));
      await expect(
        contract.connect(shop).mintWarranty(buyer.address, ethers.id("B"), "x".repeat(65), await inFuture(YEAR))
      )
        .to.be.revertedWithCustomError(contract, "NameTooLong")
        .withArgs(65n, 64n);
    });

    it("counts bytes, not letters: Latvian letters like ā take 2 bytes", async function () {
      const { contract, shop, buyer } = await loadFixture(shopFixture);
      // 32 × "ā" = 64 bytes → allowed
      await contract.connect(shop).mintWarranty(buyer.address, ethers.id("A"), "ā".repeat(32), await inFuture(YEAR));
      expect((await contract.getWarranty(1n)).productName).to.equal("ā".repeat(32));
      // 33 × "ā" = 66 bytes → too long, although it is only 33 letters
      await expect(
        contract.connect(shop).mintWarranty(buyer.address, ethers.id("B"), "ā".repeat(33), await inFuture(YEAR))
      )
        .to.be.revertedWithCustomError(contract, "NameTooLong")
        .withArgs(66n, 64n);
    });

    it("accepts normal punctuation and emoji in names", async function () {
      const { contract, shop, buyer } = await loadFixture(shopFixture);
      const name = "Ledusskapis LG GBB-61 (melns), 2026 – 75% ✓";
      await contract.connect(shop).mintWarranty(buyer.address, serialHash, name, await inFuture(YEAR));
      expect((await contract.getWarranty(1n)).productName).to.equal(name);
    });

    for (const [label, bad] of [
      ["a double quote", 'TV 55"'],
      ["a backslash", "C:\\laptop"],
      ["a new line", "Laptop\nX15"],
      ["a tab", "Laptop\tX15"],
      ["the DEL character", "Laptop\x7fX15"],
    ]) {
      it(`rejects ${label} in the product name (it would break the JSON metadata)`, async function () {
        const { contract, shop, buyer } = await loadFixture(shopFixture);
        await expect(
          contract.connect(shop).mintWarranty(buyer.address, serialHash, bad, await inFuture(YEAR))
        ).to.be.revertedWithCustomError(contract, "InvalidCharacterInName");
      });
    }

    it("rejects an end date in the past or exactly now", async function () {
      const { contract, shop, buyer } = await loadFixture(shopFixture);
      const now = await time.latest();
      await expect(contract.connect(shop).mintWarranty(buyer.address, serialHash, "TV", now - DAY))
        .to.be.revertedWithCustomError(contract, "EndDateNotInFuture")
        .withArgs(BigInt(now - DAY));
      // The end date equal to the block time of the transaction is not "in the future"
      await time.setNextBlockTimestamp(now + 10);
      await expect(
        contract.connect(shop).mintWarranty(buyer.address, serialHash, "TV", now + 10)
      ).to.be.revertedWithCustomError(contract, "EndDateNotInFuture");
    });

    it("accepts an end date just 1 second in the future", async function () {
      const { contract, shop, buyer } = await loadFixture(shopFixture);
      const now = await time.latest();
      await time.setNextBlockTimestamp(now + 10);
      await contract.connect(shop).mintWarranty(buyer.address, serialHash, "TV", now + 11);
      expect((await contract.checkWarranty(serialHash)).valid).to.equal(true);
    });

    it("accepts exactly 10 years and rejects 1 second more", async function () {
      const { contract, shop, buyer } = await loadFixture(shopFixture);
      const max = 10 * YEAR;
      let t = (await time.latest()) + 10;
      await time.setNextBlockTimestamp(t);
      await contract.connect(shop).mintWarranty(buyer.address, ethers.id("A"), "TV", t + max);

      t += 10;
      await time.setNextBlockTimestamp(t);
      await expect(contract.connect(shop).mintWarranty(buyer.address, ethers.id("B"), "TV", t + max + 1))
        .to.be.revertedWithCustomError(contract, "WarrantyPeriodTooLong")
        .withArgs(BigInt(t + max + 1), BigInt(t + max));
    });

    it("catches a typo in the year (3026 instead of 2026)", async function () {
      const { contract, shop, buyer } = await loadFixture(shopFixture);
      const year3026 = Math.floor(Date.UTC(3026, 11, 31) / 1000);
      await expect(
        contract.connect(shop).mintWarranty(buyer.address, serialHash, "TV", year3026)
      ).to.be.revertedWithCustomError(contract, "WarrantyPeriodTooLong");
    });

    it("serial numbers are case sensitive: SN-1 and sn-1 are different products", async function () {
      const { contract, shop, buyer } = await loadFixture(shopFixture);
      await contract.connect(shop).mintWarranty(buyer.address, ethers.id("SN-1"), "TV", await inFuture(YEAR));
      await contract.connect(shop).mintWarranty(buyer.address, ethers.id("sn-1"), "TV", await inFuture(YEAR));
      expect(await contract.totalSupply()).to.equal(2n);
    });

    it("a failed issue changes nothing (no token, serial still free, counter unchanged)", async function () {
      const { contract, shop, buyer } = await loadFixture(shopFixture);
      await expect(contract.connect(shop).mintWarranty(buyer.address, serialHash, "", await inFuture(YEAR))).to.be
        .reverted;
      expect(await contract.totalSupply()).to.equal(0n);
      expect(await contract.tokenIdOfSerial(serialHash)).to.equal(0n);
      expect((await contract.shopInfo(shop.address)).warrantiesIssued).to.equal(0n);
      // The next successful warranty still gets id 1
      await contract.connect(shop).mintWarranty(buyer.address, serialHash, "TV", await inFuture(YEAR));
      expect(await contract.ownerOf(1n)).to.equal(buyer.address);
    });
  });

  // =========================================================================
  // 5. Issuing warranties – stored data
  // =========================================================================

  describe("Issuing – stored data", function () {
    it("token ids count up from 1, so 0 always means 'no warranty'", async function () {
      const { contract, shop, buyer } = await loadFixture(shopFixture);
      for (let i = 1; i <= 3; i++) {
        await contract.connect(shop).mintWarranty(buyer.address, ethers.id(`SN-${i}`), "TV", await inFuture(YEAR));
        expect(await contract.tokenIdOfSerial(ethers.id(`SN-${i}`))).to.equal(BigInt(i));
      }
      expect(await contract.tokenIdOfSerial(ethers.id("unknown"))).to.equal(0n);
    });

    it("counts warranties issued per shop", async function () {
      const { contract, admin, shop, shop2, buyer } = await loadFixture(shopFixture);
      await contract.connect(admin).registerShop(shop2.address);
      await contract.connect(shop).mintWarranty(buyer.address, ethers.id("1"), "TV", await inFuture(YEAR));
      await contract.connect(shop).mintWarranty(buyer.address, ethers.id("2"), "TV", await inFuture(YEAR));
      await contract.connect(shop2).mintWarranty(buyer.address, ethers.id("3"), "TV", await inFuture(YEAR));
      expect((await contract.shopInfo(shop.address)).warrantiesIssued).to.equal(2n);
      expect((await contract.shopInfo(shop2.address)).warrantiesIssued).to.equal(1n);
    });

    it("warrantyDetails returns everything in one call", async function () {
      const { contract, shop, buyer, tokenId, endDate } = await loadFixture(issuedFixture);
      const v = await contract.warrantyDetails(tokenId);
      expect(v.tokenId).to.equal(1n);
      expect(v.serialHash).to.equal(serialHash);
      expect(v.productName).to.equal("Laptop X15");
      expect(v.issuer).to.equal(shop.address);
      expect(v.issuerName).to.equal("Elkor Riga");
      expect(v.issuerApproved).to.equal(true);
      expect(v.owner).to.equal(buyer.address);
      expect(v.issuedAt).to.equal(BigInt(await time.latest()));
      expect(v.endDate).to.equal(BigInt(endDate));
      expect(v.transferCount).to.equal(0n);
      expect(v.valid).to.equal(true);
    });

    it("warrantyDetailsBySerial gives the same result as warrantyDetails", async function () {
      const { contract, tokenId } = await loadFixture(issuedFixture);
      expect(await contract.warrantyDetailsBySerial(serialHash)).to.deep.equal(await contract.warrantyDetails(tokenId));
    });

    it("privacy: only the hash is stored, the serial number itself is never sent to the blockchain", async function () {
      const { contract, shop, buyer } = await loadFixture(shopFixture);
      const serial = "SN-PRIVATE-777";
      const tx = await contract
        .connect(shop)
        .mintWarranty(buyer.address, ethers.id(serial), "Laptop X15", await inFuture(YEAR));
      // The transaction data is public on the blockchain. Check the serial number is not in it.
      const serialHex = Buffer.from(serial, "utf8").toString("hex");
      expect(tx.data.toLowerCase()).to.not.include(serialHex);
      expect((await contract.getWarranty(1n)).serialHash).to.equal(ethers.id(serial));
    });

    it("tokenURI returns readable JSON metadata for wallets", async function () {
      const { contract, tokenId, endDate } = await loadFixture(issuedFixture);
      const meta = decodeTokenURI(await contract.tokenURI(tokenId));
      expect(meta.name).to.equal("Warranty #1");
      expect(meta.description).to.include("Laptop X15");
      const attr = Object.fromEntries(meta.attributes.map((a) => [a.trait_type, a.value]));
      expect(attr).to.deep.equal({ Product: "Laptop X15", Status: "Valid", "Valid until": endDate, Resales: 0 });
    });

    it("tokenURI shows Expired and the number of resales", async function () {
      const { contract, buyer, newOwner, tokenId, endDate } = await loadFixture(issuedFixture);
      await contract.connect(buyer).transferFrom(buyer.address, newOwner.address, tokenId);
      await time.increaseTo(endDate + 1);
      const attr = Object.fromEntries(
        decodeTokenURI(await contract.tokenURI(tokenId)).attributes.map((a) => [a.trait_type, a.value])
      );
      expect(attr.Status).to.equal("Expired");
      expect(attr.Resales).to.equal(1);
    });

    it("tokenURI with Latvian letters is still valid JSON", async function () {
      const { contract, shop, buyer } = await loadFixture(shopFixture);
      await contract.connect(shop).mintWarranty(buyer.address, serialHash, "Veļas mašīna Bosch", await inFuture(YEAR));
      expect(decodeTokenURI(await contract.tokenURI(1n)).attributes[0].value).to.equal("Veļas mašīna Bosch");
    });
  });

  // =========================================================================
  // 6. Validity and expiry
  // =========================================================================

  describe("Validity and expiry", function () {
    it("is still valid at exactly the end date and expired 1 second later", async function () {
      const { contract, endDate } = await loadFixture(issuedFixture);
      await time.increaseTo(endDate);
      expect((await contract.checkWarranty(serialHash)).valid).to.equal(true);
      await time.increase(1);
      expect((await contract.checkWarranty(serialHash)).valid).to.equal(false);
    });

    it("an expired warranty still exists and still shows owner, shop and end date", async function () {
      const { contract, shop, buyer, endDate } = await loadFixture(issuedFixture);
      await time.increaseTo(endDate + 30 * DAY);
      const [issuer, owner, end, valid] = await contract.checkWarranty(serialHash);
      expect([issuer, owner, end, valid]).to.deep.equal([shop.address, buyer.address, BigInt(endDate), false]);
      expect(await contract.warrantiesOf(buyer.address)).to.deep.equal([1n]);
    });

    it("an expired warranty cannot be issued again for the same serial number", async function () {
      const { contract, shop, buyer, endDate } = await loadFixture(issuedFixture);
      await time.increaseTo(endDate + 1);
      await expect(
        contract.connect(shop).mintWarranty(buyer.address, serialHash, "Laptop X15", await inFuture(YEAR))
      ).to.be.revertedWithCustomError(contract, "SerialAlreadyHasWarranty");
    });

    it("warranties with different end dates expire independently", async function () {
      const { contract, shop, buyer } = await loadFixture(shopFixture);
      const short = await inFuture(30 * DAY);
      const long = await inFuture(2 * YEAR);
      await contract.connect(shop).mintWarranty(buyer.address, ethers.id("SHORT"), "Cable", short);
      await contract.connect(shop).mintWarranty(buyer.address, ethers.id("LONG"), "Laptop", long);
      await time.increaseTo(short + 1);
      expect((await contract.getWarranty(1n)).valid).to.equal(false);
      expect((await contract.getWarranty(2n)).valid).to.equal(true);
    });

    it("blocking the shop does NOT cancel warranties it already issued", async function () {
      const { contract, admin, shop, buyer, tokenId } = await loadFixture(issuedFixture);
      await contract.connect(admin).removeShop(shop.address);
      const [issuer, owner, , valid] = await contract.checkWarranty(serialHash);
      expect(issuer).to.equal(shop.address);
      expect(owner).to.equal(buyer.address);
      expect(valid).to.equal(true);
      // The repair service can see that the shop has been blocked since
      expect((await contract.warrantyDetails(tokenId)).issuerApproved).to.equal(false);
    });
  });

  // =========================================================================
  // 7. Transfers (resale)
  // =========================================================================

  describe("Transfers", function () {
    it("counts resales in transferCount; the issuing is not counted", async function () {
      const { contract, buyer, newOwner, stranger, tokenId } = await loadFixture(issuedFixture);
      expect((await contract.warrantyDetails(tokenId)).transferCount).to.equal(0n);
      await contract.connect(buyer).transferFrom(buyer.address, newOwner.address, tokenId);
      await contract.connect(newOwner).transferFrom(newOwner.address, stranger.address, tokenId);
      const v = await contract.warrantyDetails(tokenId);
      expect(v.transferCount).to.equal(2n);
      expect(v.owner).to.equal(stranger.address);
    });

    it("the old owner loses the right to transfer after selling", async function () {
      const { contract, buyer, newOwner, tokenId } = await loadFixture(issuedFixture);
      await contract.connect(buyer).transferFrom(buyer.address, newOwner.address, tokenId);
      await expect(
        contract.connect(buyer).transferFrom(newOwner.address, buyer.address, tokenId)
      ).to.be.revertedWithCustomError(contract, "ERC721InsufficientApproval");
    });

    it("a wrong 'from' address is refused", async function () {
      const { contract, buyer, newOwner, stranger, tokenId } = await loadFixture(issuedFixture);
      await expect(contract.connect(buyer).transferFrom(stranger.address, newOwner.address, tokenId))
        .to.be.revertedWithCustomError(contract, "ERC721IncorrectOwner")
        .withArgs(stranger.address, tokenId, buyer.address);
    });

    it("cannot transfer to the zero address (the warranty would be lost)", async function () {
      const { contract, buyer, tokenId } = await loadFixture(issuedFixture);
      await expect(contract.connect(buyer).transferFrom(buyer.address, ethers.ZeroAddress, tokenId))
        .to.be.revertedWithCustomError(contract, "ERC721InvalidReceiver")
        .withArgs(ethers.ZeroAddress);
    });

    it("safeTransferFrom refuses a contract that cannot hold the token", async function () {
      const { contract, buyer, tokenId } = await loadFixture(issuedFixture);
      const target = await contract.getAddress();
      await expect(
        contract.connect(buyer)["safeTransferFrom(address,address,uint256)"](buyer.address, target, tokenId)
      ).to.be.revertedWithCustomError(contract, "ERC721InvalidReceiver");
    });

    it("safeTransferFrom to a normal wallet works", async function () {
      const { contract, buyer, newOwner, tokenId } = await loadFixture(issuedFixture);
      await contract.connect(buyer)["safeTransferFrom(address,address,uint256)"](buyer.address, newOwner.address, tokenId);
      expect(await contract.ownerOf(tokenId)).to.equal(newOwner.address);
    });

    it("transferring a warranty that does not exist fails", async function () {
      const { contract, buyer, newOwner } = await loadFixture(issuedFixture);
      await expect(contract.connect(buyer).transferFrom(buyer.address, newOwner.address, 99n))
        .to.be.revertedWithCustomError(contract, "ERC721NonexistentToken")
        .withArgs(99n);
    });

    it("an approved address (e.g. a resale platform) can transfer once, then the approval is cleared", async function () {
      const { contract, buyer, newOwner, stranger, tokenId } = await loadFixture(issuedFixture);
      await expect(contract.connect(buyer).approve(stranger.address, tokenId))
        .to.emit(contract, "Approval")
        .withArgs(buyer.address, stranger.address, tokenId);
      await contract.connect(stranger).transferFrom(buyer.address, newOwner.address, tokenId);
      expect(await contract.ownerOf(tokenId)).to.equal(newOwner.address);
      expect(await contract.getApproved(tokenId)).to.equal(ethers.ZeroAddress);
      await expect(
        contract.connect(stranger).transferFrom(newOwner.address, stranger.address, tokenId)
      ).to.be.revertedWithCustomError(contract, "ERC721InsufficientApproval");
    });

    it("an operator approved for all can transfer all the owner's warranties", async function () {
      const { contract, shop, buyer, newOwner, stranger } = await loadFixture(issuedFixture);
      await contract.connect(shop).mintWarranty(buyer.address, ethers.id("SN-2"), "Phone", await inFuture(YEAR));
      await contract.connect(buyer).setApprovalForAll(stranger.address, true);
      await contract.connect(stranger).transferFrom(buyer.address, newOwner.address, 1n);
      await contract.connect(stranger).transferFrom(buyer.address, newOwner.address, 2n);
      expect(await contract.warrantiesOf(newOwner.address)).to.deep.equal([1n, 2n]);
      // Taking the approval back works
      await contract.connect(buyer).setApprovalForAll(stranger.address, false);
      expect(await contract.isApprovedForAll(buyer.address, stranger.address)).to.equal(false);
    });

    it("an expired warranty can still be transferred with the product, it just stays expired", async function () {
      const { contract, buyer, newOwner, tokenId, endDate } = await loadFixture(issuedFixture);
      await time.increaseTo(endDate + 1);
      await contract.connect(buyer).transferFrom(buyer.address, newOwner.address, tokenId);
      const [, owner, , valid] = await contract.checkWarranty(serialHash);
      expect(owner).to.equal(newOwner.address);
      expect(valid).to.equal(false);
    });

    it("transfers keep working while issuing is paused", async function () {
      const { contract, admin, buyer, newOwner, tokenId } = await loadFixture(issuedFixture);
      await contract.connect(admin).pause();
      await contract.connect(buyer).transferFrom(buyer.address, newOwner.address, tokenId);
      expect(await contract.ownerOf(tokenId)).to.equal(newOwner.address);
    });

    it("transfers keep working after the issuing shop is blocked", async function () {
      const { contract, admin, shop, buyer, newOwner, tokenId } = await loadFixture(issuedFixture);
      await contract.connect(admin).removeShop(shop.address);
      await contract.connect(buyer).transferFrom(buyer.address, newOwner.address, tokenId);
      expect((await contract.checkWarranty(serialHash)).owner).to.equal(newOwner.address);
    });
  });

  // =========================================================================
  // 8. Read functions for the web app
  // =========================================================================

  describe("Read functions", function () {
    it("checkWarranty reverts NoWarrantyForSerial for an unknown serial number", async function () {
      const { contract } = await loadFixture(issuedFixture);
      const unknown = ethers.id("SN-9999");
      await expect(contract.checkWarranty(unknown))
        .to.be.revertedWithCustomError(contract, "NoWarrantyForSerial")
        .withArgs(unknown);
      await expect(contract.warrantyDetailsBySerial(unknown)).to.be.revertedWithCustomError(
        contract,
        "NoWarrantyForSerial"
      );
    });

    it("anyone can check a warranty, without a registered wallet", async function () {
      const { contract, stranger } = await loadFixture(issuedFixture);
      const [, , , valid] = await contract.connect(stranger).checkWarranty(serialHash);
      expect(valid).to.equal(true);
    });

    it("getWarranty, warrantyDetails and tokenURI revert for a token that does not exist", async function () {
      const { contract } = await loadFixture(issuedFixture);
      for (const fn of ["getWarranty", "warrantyDetails", "tokenURI", "ownerOf"]) {
        await expect(contract[fn](42n)).to.be.revertedWithCustomError(contract, "ERC721NonexistentToken").withArgs(42n);
      }
    });

    it("warrantiesOf is empty for a wallet without warranties", async function () {
      const { contract, stranger } = await loadFixture(issuedFixture);
      expect(await contract.warrantiesOf(stranger.address)).to.deep.equal([]);
    });

    it("warrantiesOf rejects the zero address", async function () {
      const { contract } = await loadFixture(issuedFixture);
      await expect(contract.warrantiesOf(ethers.ZeroAddress))
        .to.be.revertedWithCustomError(contract, "ERC721InvalidOwner")
        .withArgs(ethers.ZeroAddress);
    });

    it("warrantiesOf stays correct after transfers in both directions", async function () {
      const { contract, shop, buyer, newOwner } = await loadFixture(shopFixture);
      for (const s of ["A", "B", "C"]) {
        await contract.connect(shop).mintWarranty(buyer.address, ethers.id(s), "TV", await inFuture(YEAR));
      }
      await contract.connect(buyer).transferFrom(buyer.address, newOwner.address, 1n);
      // The order can change after a transfer (ERC-721 Enumerable), so compare as sets.
      const sorted = async (a) => [...(await contract.warrantiesOf(a))].sort();
      expect(await sorted(buyer.address)).to.deep.equal([2n, 3n]);
      expect(await sorted(newOwner.address)).to.deep.equal([1n]);
      await contract.connect(newOwner).transferFrom(newOwner.address, buyer.address, 1n);
      expect(await sorted(buyer.address)).to.deep.equal([1n, 2n, 3n]);
      expect(await sorted(newOwner.address)).to.deep.equal([]);
    });

    it("warrantiesOf handles a wallet with many warranties", async function () {
      const { contract, shop, buyer } = await loadFixture(shopFixture);
      for (let i = 0; i < 25; i++) {
        await contract.connect(shop).mintWarranty(buyer.address, ethers.id(`BULK-${i}`), "Cable", await inFuture(YEAR));
      }
      const ids = await contract.warrantiesOf(buyer.address);
      expect(ids.length).to.equal(25);
      expect(new Set(ids.map(String)).size).to.equal(25); // no duplicates
    });
  });

  // =========================================================================
  // 9. Voiding a warranty issued by mistake
  // =========================================================================

  describe("Voiding a mistaken warranty", function () {
    it("the issuing shop can void it within 24 hours; the serial number becomes free again", async function () {
      const { contract, shop, buyer, tokenId } = await loadFixture(issuedFixture);
      await expect(contract.connect(shop).voidWarranty(tokenId))
        .to.emit(contract, "WarrantyVoided")
        .withArgs(tokenId, shop.address, serialHash)
        .and.to.emit(contract, "Transfer")
        .withArgs(buyer.address, ethers.ZeroAddress, tokenId);
      expect(await contract.totalSupply()).to.equal(0n);
      expect(await contract.tokenIdOfSerial(serialHash)).to.equal(0n);
      expect(await contract.warrantiesOf(buyer.address)).to.deep.equal([]);
      await expect(contract.checkWarranty(serialHash)).to.be.revertedWithCustomError(contract, "NoWarrantyForSerial");
    });

    it("after voiding, the same serial can be issued again with a NEW token id", async function () {
      const { contract, shop, newOwner, tokenId } = await loadFixture(issuedFixture);
      await contract.connect(shop).voidWarranty(tokenId);
      await contract.connect(shop).mintWarranty(newOwner.address, serialHash, "Laptop X15", await inFuture(YEAR));
      expect(await contract.tokenIdOfSerial(serialHash)).to.equal(2n); // token ids are never reused
      expect((await contract.checkWarranty(serialHash)).owner).to.equal(newOwner.address);
    });

    it("voiding does not lower the shop's 'warranties issued' counter", async function () {
      const { contract, shop, tokenId } = await loadFixture(issuedFixture);
      await contract.connect(shop).voidWarranty(tokenId);
      expect((await contract.shopInfo(shop.address)).warrantiesIssued).to.equal(1n);
    });

    it("works at exactly 24 hours and fails 1 second later", async function () {
      const { contract, shop, buyer } = await loadFixture(shopFixture);
      await contract.connect(shop).mintWarranty(buyer.address, ethers.id("A"), "TV", await inFuture(YEAR));
      const issuedA = Number((await contract.warrantyDetails(1n)).issuedAt);
      await contract.connect(shop).mintWarranty(buyer.address, ethers.id("B"), "TV", await inFuture(YEAR));
      const issuedB = Number((await contract.warrantyDetails(2n)).issuedAt);

      await time.setNextBlockTimestamp(issuedA + DAY);
      await contract.connect(shop).voidWarranty(1n); // exactly 24 h → allowed

      await time.setNextBlockTimestamp(issuedB + DAY + 1);
      await expect(contract.connect(shop).voidWarranty(2n))
        .to.be.revertedWithCustomError(contract, "VoidWindowClosed")
        .withArgs(2n);
    });

    it("only the issuing shop can void – not the buyer, another shop or the admin", async function () {
      const { contract, admin, shop, shop2, buyer, tokenId } = await loadFixture(issuedFixture);
      await contract.connect(admin).registerShop(shop2.address);
      for (const who of [buyer, shop2, admin]) {
        await expect(contract.connect(who).voidWarranty(tokenId))
          .to.be.revertedWithCustomError(contract, "NotIssuer")
          .withArgs(who.address, shop.address);
      }
    });

    it("cannot void after the warranty has been transferred (resold)", async function () {
      const { contract, shop, buyer, newOwner, tokenId } = await loadFixture(issuedFixture);
      await contract.connect(buyer).transferFrom(buyer.address, newOwner.address, tokenId);
      await expect(contract.connect(shop).voidWarranty(tokenId))
        .to.be.revertedWithCustomError(contract, "AlreadyTransferred")
        .withArgs(tokenId);
    });

    it("cannot void after transferring away and back (transferCount is not 0)", async function () {
      const { contract, shop, buyer, newOwner, tokenId } = await loadFixture(issuedFixture);
      await contract.connect(buyer).transferFrom(buyer.address, newOwner.address, tokenId);
      await contract.connect(newOwner).transferFrom(newOwner.address, buyer.address, tokenId);
      await expect(contract.connect(shop).voidWarranty(tokenId)).to.be.revertedWithCustomError(
        contract,
        "AlreadyTransferred"
      );
    });

    it("a blocked shop cannot void", async function () {
      const { contract, admin, shop, tokenId } = await loadFixture(issuedFixture);
      await contract.connect(admin).removeShop(shop.address);
      await expect(contract.connect(shop).voidWarranty(tokenId))
        .to.be.revertedWithCustomError(contract, "NotApprovedShop")
        .withArgs(shop.address);
    });

    it("cannot void a token that does not exist or was already voided", async function () {
      const { contract, shop, tokenId } = await loadFixture(issuedFixture);
      await expect(contract.connect(shop).voidWarranty(7n)).to.be.revertedWithCustomError(
        contract,
        "ERC721NonexistentToken"
      );
      await contract.connect(shop).voidWarranty(tokenId);
      await expect(contract.connect(shop).voidWarranty(tokenId)).to.be.revertedWithCustomError(
        contract,
        "ERC721NonexistentToken"
      );
    });

    it("voiding is still possible while issuing is paused (to fix mistakes)", async function () {
      const { contract, admin, shop, tokenId } = await loadFixture(issuedFixture);
      await contract.connect(admin).pause();
      await contract.connect(shop).voidWarranty(tokenId);
      expect(await contract.totalSupply()).to.equal(0n);
    });
  });

  // =========================================================================
  // 10. Emergency pause
  // =========================================================================

  describe("Emergency pause", function () {
    it("pause stops new warranties; checking still works", async function () {
      const { contract, admin, shop, buyer } = await loadFixture(issuedFixture);
      await expect(contract.connect(admin).pause()).to.emit(contract, "Paused").withArgs(admin.address);
      await expect(
        contract.connect(shop).mintWarranty(buyer.address, ethers.id("SN-2"), "TV", await inFuture(YEAR))
      ).to.be.revertedWithCustomError(contract, "EnforcedPause");
      expect((await contract.checkWarranty(serialHash)).valid).to.equal(true);
    });

    it("unpause allows issuing again", async function () {
      const { contract, admin, shop, buyer } = await loadFixture(shopFixture);
      await contract.connect(admin).pause();
      await expect(contract.connect(admin).unpause()).to.emit(contract, "Unpaused").withArgs(admin.address);
      await contract.connect(shop).mintWarranty(buyer.address, serialHash, "TV", await inFuture(YEAR));
      expect(await contract.totalSupply()).to.equal(1n);
    });

    it("cannot pause twice or unpause when not paused", async function () {
      const { contract, admin } = await loadFixture(deployFixture);
      await expect(contract.connect(admin).unpause()).to.be.revertedWithCustomError(contract, "ExpectedPause");
      await contract.connect(admin).pause();
      await expect(contract.connect(admin).pause()).to.be.revertedWithCustomError(contract, "EnforcedPause");
    });

    it("the admin can still manage shops while paused", async function () {
      const { contract, admin, shop, shop2 } = await loadFixture(shopFixture);
      await contract.connect(admin).pause();
      await contract.connect(admin).registerShop(shop2.address);
      await contract.connect(admin).removeShop(shop.address);
      expect(await contract.isShop(shop2.address)).to.equal(true);
      expect(await contract.isShop(shop.address)).to.equal(false);
    });
  });

  // =========================================================================
  // 11. Admin hand-over
  // =========================================================================

  describe("Admin hand-over", function () {
    it("hands over the admin role in two steps", async function () {
      const { contract, admin, shop2, stranger } = await loadFixture(deployFixture);
      await expect(contract.connect(admin).transferOwnership(stranger.address))
        .to.emit(contract, "OwnershipTransferStarted")
        .withArgs(admin.address, stranger.address);
      // Nothing changes until the new admin accepts
      expect(await contract.owner()).to.equal(admin.address);
      expect(await contract.pendingOwner()).to.equal(stranger.address);

      await expect(contract.connect(stranger).acceptOwnership())
        .to.emit(contract, "OwnershipTransferred")
        .withArgs(admin.address, stranger.address);
      expect(await contract.owner()).to.equal(stranger.address);

      // The new admin can register shops, the old one cannot
      await contract.connect(stranger).registerShop(shop2.address);
      await expect(contract.connect(admin).registerShop(admin.address)).to.be.revertedWithCustomError(
        contract,
        "OwnableUnauthorizedAccount"
      );
    });

    it("only the pending admin can accept", async function () {
      const { contract, admin, shop, stranger } = await loadFixture(deployFixture);
      await contract.connect(admin).transferOwnership(stranger.address);
      await expect(contract.connect(shop).acceptOwnership())
        .to.be.revertedWithCustomError(contract, "OwnableUnauthorizedAccount")
        .withArgs(shop.address);
    });

    it("a wrong hand-over can be cancelled before it is accepted", async function () {
      const { contract, admin, stranger } = await loadFixture(deployFixture);
      await contract.connect(admin).transferOwnership(stranger.address); // typo in the address
      await contract.connect(admin).transferOwnership(ethers.ZeroAddress); // cancel
      await expect(contract.connect(stranger).acceptOwnership()).to.be.revertedWithCustomError(
        contract,
        "OwnableUnauthorizedAccount"
      );
      expect(await contract.owner()).to.equal(admin.address);
    });

    it("the admin role cannot be given up (renounceOwnership is disabled)", async function () {
      const { contract, admin, stranger } = await loadFixture(deployFixture);
      await expect(contract.connect(admin).renounceOwnership()).to.be.revertedWithCustomError(
        contract,
        "RenounceDisabled"
      );
      await expect(contract.connect(stranger).renounceOwnership()).to.be.revertedWithCustomError(
        contract,
        "OwnableUnauthorizedAccount"
      );
      expect(await contract.owner()).to.equal(admin.address);
    });
  });

  // =========================================================================
  // 12. Full story, as in the presentation
  // =========================================================================

  describe("Full scenario", function () {
    it("sale → check at repair → resale → check again → expiry", async function () {
      const { contract, admin, shop, buyer, newOwner, stranger: repair } = await loadFixture(deployFixture);
      const serial = ethers.id("LG-OLED55-000123");

      // 1. Admin approves the shop
      await contract.connect(admin).registerShopWithName(shop.address, "Elkor Riga");

      // 2. Sale: the shop issues a 2-year warranty to the buyer
      const endDate = await inFuture(2 * YEAR);
      await expect(contract.connect(shop).mintWarranty(buyer.address, serial, "LG OLED 55", endDate))
        .to.emit(contract, "WarrantyIssued")
        .withArgs(1n, shop.address, buyer.address, anyValue);

      // 3. Half a year later the TV breaks: the repair service checks for free
      await time.increase(YEAR / 2);
      let v = await contract.connect(repair).warrantyDetailsBySerial(serial);
      expect([v.owner, v.issuerName, v.valid]).to.deep.equal([buyer.address, "Elkor Riga", true]);

      // 4. One year later the buyer sells the TV; the warranty goes with it
      await time.increase(YEAR / 2);
      await contract.connect(buyer).transferFrom(buyer.address, newOwner.address, 1n);

      // 5. The new owner's TV breaks: the repair service sees the new owner, still valid
      v = await contract.connect(repair).warrantyDetailsBySerial(serial);
      expect([v.owner, v.transferCount, v.valid]).to.deep.equal([newOwner.address, 1n, true]);

      // 6. After the end date the warranty is expired, but the history stays
      await time.increaseTo(endDate + 1);
      v = await contract.connect(repair).warrantyDetailsBySerial(serial);
      expect([v.owner, v.issuer, v.valid]).to.deep.equal([newOwner.address, shop.address, false]);
    });

    it("two shops, several buyers: every warranty stays with the right shop and owner", async function () {
      const { contract, admin, shop, shop2, buyer, newOwner } = await loadFixture(deployFixture);
      await contract.connect(admin).registerShopWithName(shop.address, "Elkor");
      await contract.connect(admin).registerShopWithName(shop2.address, "RD Electronics");
      await contract.connect(shop).mintWarranty(buyer.address, ethers.id("E-1"), "Laptop", await inFuture(YEAR));
      await contract.connect(shop2).mintWarranty(buyer.address, ethers.id("R-1"), "Phone", await inFuture(YEAR));
      await contract.connect(shop2).mintWarranty(newOwner.address, ethers.id("R-2"), "TV", await inFuture(YEAR));

      expect((await contract.warrantyDetailsBySerial(ethers.id("E-1"))).issuerName).to.equal("Elkor");
      expect((await contract.warrantyDetailsBySerial(ethers.id("R-1"))).issuerName).to.equal("RD Electronics");
      expect((await contract.shopInfo(shop2.address)).warrantiesIssued).to.equal(2n);
      expect(await contract.totalSupply()).to.equal(3n);
      expect(await contract.balanceOf(buyer.address)).to.equal(2n);
    });
  });
});
