// A local stand-in for Apple's App Store signing chain, for tests (not a
// route). It makes a root, an intermediate and a leaf certificate shaped
// like Apple's (the intermediate carries 1.2.840.113635.100.6.2.1 and the
// leaf 1.2.840.113635.100.6.11.1, which Apple's library checks for), and
// signs JWS with the leaf the way the App Store does (ES256, x5c header).
// Tests hand the root to appStoreVerify.js setAppleRootsForTests, so the
// real SignedDataVerifier runs end to end; nothing in it is stubbed.
import rs from 'jsrsasign';
import { createPrivateKey, sign } from 'node:crypto';
import { deriveAppAccountToken } from '../../src/lib/appAccountToken.js';
import { STORE_PRODUCTS } from './entitlements.js';

const { KEYUTIL, KJUR } = rs;

function makeCert(serial, issuer, subject, pub, caKey, ext) {
  return new KJUR.asn1.x509.Certificate({
    version: 3,
    serial: { int: serial },
    issuer: { str: issuer },
    subject: { str: subject },
    notbefore: '20200101000000Z',
    notafter: '20491231000000Z',
    sbjpubkey: pub,
    sigalg: 'SHA256withECDSA',
    cakey: caKey,
    ext,
  });
}
const der = (c) => Buffer.from(c.getEncodedHex(), 'hex');

export function makeChain(name = 'Test') {
  const root = KEYUTIL.generateKeypair('EC', 'secp256r1');
  const inter = KEYUTIL.generateKeypair('EC', 'secp256r1');
  const leaf = KEYUTIL.generateKeypair('EC', 'secp256r1');
  const ca = { extname: 'basicConstraints', cA: true, critical: true };
  const rootC = makeCert(1, `/CN=${name} Root`, `/CN=${name} Root`, root.pubKeyObj, root.prvKeyObj, [ca]);
  const intC = makeCert(2, `/CN=${name} Root`, `/CN=${name} Intermediate`, inter.pubKeyObj, root.prvKeyObj, [ca, { extname: '1.2.840.113635.100.6.2.1', extn: '0500' }]);
  const leafC = makeCert(3, `/CN=${name} Intermediate`, `/CN=${name} Leaf`, leaf.pubKeyObj, inter.prvKeyObj, [{ extname: '1.2.840.113635.100.6.11.1', extn: '0500' }]);
  const key = createPrivateKey(KEYUTIL.getPEM(leaf.prvKeyObj, 'PKCS8PRV'));
  const x5c = [leafC, intC, rootC].map((c) => der(c).toString('base64'));
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  return {
    rootDer: der(rootC),
    sign(payload) {
      const input = `${b64({ alg: 'ES256', x5c })}.${b64(payload)}`;
      return `${input}.${sign('sha256', Buffer.from(input), { key, dsaEncoding: 'ieee-p1363' }).toString('base64url')}`;
    },
  };
}

export const BUNDLE = 'com.landmarkhunters.app';
const DAY = 86400000;
let seq = 1000;

// A transaction payload (JWSTransactionDecodedPayload).
export function txPayload(over = {}) {
  const now = over.now ?? Date.now();
  const id = String(seq++);
  const { now: _n, ...rest } = over;
  return {
    transactionId: id,
    originalTransactionId: id,
    bundleId: BUNDLE,
    productId: STORE_PRODUCTS.monthly,
    purchaseDate: now,
    originalPurchaseDate: now,
    expiresDate: now + 30 * DAY,
    type: 'Auto-Renewable Subscription',
    inAppOwnershipType: 'PURCHASED',
    environment: 'Sandbox',
    signedDate: now,
    ...rest,
  };
}

export const trialPayload = (over = {}) => {
  const now = over.now ?? Date.now();
  return txPayload({ offerType: 1, offerDiscountType: 'FREE_TRIAL', expiresDate: now + 7 * DAY, ...over });
};

export const tripPassPayload = (over = {}) => txPayload({ productId: STORE_PRODUCTS.tripPass, type: 'Consumable', expiresDate: undefined, ...over });

export const renewalPayload = (over = {}) => ({
  originalTransactionId: over.originalTransactionId,
  productId: STORE_PRODUCTS.monthly,
  autoRenewProductId: STORE_PRODUCTS.monthly,
  autoRenewStatus: 1,
  environment: 'Sandbox',
  signedDate: over.signedDate ?? Date.now(),
  ...over,
});

let nseq = 1;
// A signed App Store Server Notification V2 body.
export function notification(chain, type, { subtype, tx, renewal, uuid, environment = 'Sandbox', bundleId = BUNDLE, now = Date.now() } = {}) {
  const data = { bundleId, environment, ...(tx ? { signedTransactionInfo: chain.sign(tx) } : {}), ...(renewal ? { signedRenewalInfo: chain.sign(renewal) } : {}) };
  return chain.sign({ notificationType: type, ...(subtype ? { subtype } : {}), notificationUUID: uuid || `00000000-0000-4000-8000-${String(nseq++).padStart(12, '0')}`, data, version: '2.0', signedDate: now });
}

export const tokenFor = (uid) => deriveAppAccountToken(uid);
