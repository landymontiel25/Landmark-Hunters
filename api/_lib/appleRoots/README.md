# Apple root certificates

The App Store signs every StoreKit 2 transaction and every App Store Server
Notification with a certificate chain that ends at one of Apple's root
certificate authorities. `api/_lib/appStoreVerify.js` hands these files to
Apple's `SignedDataVerifier` (`@apple/app-store-server-library`) as the only
roots it trusts. They are public certificates, not secrets.

| File | Certificate | Downloaded from | SHA-256 fingerprint |
|---|---|---|---|
| `AppleRootCA-G3.cer` | Apple Root CA - G3 (expires 2039-04-30) | https://www.apple.com/certificateauthority/AppleRootCA-G3.cer | `63:34:3A:BF:B8:9A:6A:03:EB:B5:7E:9B:3F:5F:A7:BE:7C:4F:5C:75:6F:30:17:B3:A8:C4:88:C3:65:3E:91:79` |
| `AppleRootCA-G2.cer` | Apple Root CA - G2 (expires 2039-04-30) | https://www.apple.com/certificateauthority/AppleRootCA-G2.cer | `C2:B9:B0:42:DD:57:83:0E:7D:11:7D:AC:55:AC:8A:E1:94:07:D3:8E:41:D8:8F:32:15:BC:3A:89:04:44:A0:50` |

Both were downloaded on 2026-12-31 from Apple's certificate authority page
(https://www.apple.com/certificateauthority/). App Store signed data chains
to G3 today; G2 is kept as Apple's own samples do. To check a file:

    openssl x509 -inform der -in AppleRootCA-G3.cer -noout -subject -enddate -fingerprint -sha256

`vercel.json` ships them with `api/store-verify.js` and
`api/app-store-notifications.js` (`includeFiles`).
