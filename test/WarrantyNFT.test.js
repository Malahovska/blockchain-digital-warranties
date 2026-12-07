// OWNER: Person 5. Write each test below. Run with:  npx hardhat test
// Tests without a function body are shown as "pending" until you fill them in.
const { expect } = require("chai");
const { ethers } = require("hardhat");
const { time } = require("@nomicfoundation/hardhat-network-helpers");

describe("WarrantyNFT", function () {
  let contract, admin, shop, buyer, newOwner, stranger;
  const serialHash = ethers.id("SN-12345"); // keccak256 of the serial number

  beforeEach(async function () {
    [admin, shop, buyer, newOwner, stranger] = await ethers.getSigners();
    const Factory = await ethers.getContractFactory("WarrantyNFT");
    contract = await Factory.deploy();
    await contract.waitForDeployment();
  });

  // Example to copy (works once Person 4 writes registerShop):
  it("admin can register a shop", async function () {
    await contract.connect(admin).registerShop(shop.address);
    expect(await contract.isShop(shop.address)).to.equal(true);
  });

  it("a non-admin cannot register a shop");
  it("an approved shop can issue a warranty to a buyer");
  it("an unregistered shop is blocked from issuing");
  it("the same serial number cannot get two warranties");
  it("checkWarranty shows valid before the end date");
  it("checkWarranty shows expired after the end date"); // use time.increase(...)
  it("the owner can transfer the warranty and checkWarranty shows the new owner");
  it("only the owner can transfer the warranty");
  it("warrantiesOf lists the buyer's warranties");
  it("measure gas: mint and transfer"); // (await tx.wait()).gasUsed – put the numbers in the paper
});
