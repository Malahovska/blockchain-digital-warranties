// Fake data so every page works before the contract is deployed.
// Lives only in memory: refreshing the page resets it.
const day = 24 * 60 * 60;
const now = () => Math.floor(Date.now() / 1000);

export const DUMMY_ADMIN = "0xAdmin000000000000000000000000000000000001";
export const DUMMY_SHOP = "0xShop0000000000000000000000000000000000002";
export const DUMMY_ME = "0xBuyer000000000000000000000000000000000003";

export const dummyState = {
  shops: [DUMMY_SHOP],
  warranties: [
    // serial numbers for testing the repair page: SN-1001 (valid), SN-1002 (expired)
    { tokenId: 1, serial: "SN-1001", productName: "Laptop X15", endDate: now() + 400 * day, issuer: DUMMY_SHOP, owner: DUMMY_ME },
    { tokenId: 2, serial: "SN-1002", productName: "Headphones Pro", endDate: now() - 10 * day, issuer: DUMMY_SHOP, owner: DUMMY_ME },
  ],
  nextId: 3,
};
