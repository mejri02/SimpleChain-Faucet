# SimpleChain Faucet Bot

Automated faucet claimer for [SimpleChain](https://www.simplechain.com/developer/faucet) — generates wallets, solves Turnstile CAPTCHA via 2Captcha, claims 0.1 SPC per wallet, and consolidates funds to a recipient address. Supports HTTP and SOCKS5 proxies.

---

## Features

- ✅ Auto-generate EVM wallets and save to JSON
- ✅ Solves Cloudflare Turnstile via 2Captcha API
- ✅ Claims 0.1 SPC per wallet from the faucet
- ✅ Fresh CAPTCHA token + fresh proxy per wallet
- ✅ Auto-sends claimed funds to a recipient address
- ✅ HTTP & SOCKS5 proxy support with rotation
- ✅ Proxy fallback (retries direct if proxy fails)
- ✅ Proxy statistics summary

---

## Requirements

- Node.js `v18+`
- npm
- A [2Captcha](https://2captcha.com) account with API key and balance

---

## Installation

```bash
git clone https://github.com/mejri02/SimpleChain-Faucet
cd SimpleChain-Faucet
npm install
```

---

## Dependencies

```bash
npm install axios ethers https-proxy-agent socks-proxy-agent
```

---

## Configuration Files

### `2captcha.txt`

Your 2Captcha API key (one line):

```
YOUR_2CAPTCHA_API_KEY
```

### `recipient.txt`

The wallet address that will receive all consolidated funds:

```
0xYourRecipientAddressHere
```

### `proxy.txt` *(optional)*

One proxy per line. Supports HTTP and SOCKS5:

```
http://user:pass@host:port
socks5://user:pass@host:port
http://host:port
```

Proxies rotate sequentially across wallets. If a proxy fails, the bot retries the request directly.

### `wallets_created.json` *(auto-generated)*

Created automatically by Option 1. Contains private keys and addresses. **Back this up securely.**

---

## Usage

```bash
node index.js
```

You'll see an interactive menu:

```
==================================================
   SIMPLECHAIN BOT - AUTO CLAIM & SEND
==================================================
1️⃣  Create new wallets
2️⃣  Claim faucet for wallets & send to recipient
3️⃣  Show proxy stats
4️⃣  Exit
==================================================
```

---

## Workflow

### Step 1 — Create wallets (Option 1)

```
How many wallets to create? 10

✅ Wallet 1: 0xabc...
✅ Wallet 2: 0xdef...
...
💾 Saved 10 wallets to wallets_created.json
```

### Step 2 — Claim & send (Option 2)

The bot will:
1. Load wallets from `wallets_created.json`
2. Load recipient from `recipient.txt`
3. For each wallet: get a fresh proxy → solve Turnstile → claim faucet
4. After all claims: consolidate 0.1 SPC from each wallet to the recipient

---

## Output Example

```
📊 Loaded 10 wallets
📤 Recipient: 0xYourAddress

🚀 Starting faucet claims (fresh token for each wallet)...

🔄 [1/10] Processing: 0xabc123...
🌐 Using proxy: http://user:pass@host:port
🎯 Solving Turnstile...
✅ Got fresh token: 0.AKbv3Y...
✅ SUCCESS - 0xabc123...
   Tx: 0xdeadbeef...

⏳ Waiting 6.3 seconds...

🔄 [2/10] Processing: 0xdef456...
...

📤 Sending funds to recipient...
📤 Sending 0.1 SPC from 0xabc123... to 0xYourAddress
   Tx: 0x111...
✅ Transaction confirmed!

==================================================
📊 FINAL SUMMARY
==================================================
✅ Successfully claimed: 9/10
❌ Failed: 1/10
==================================================
📊 PROXY STATISTICS
==================================================
🌐 Total proxy requests: 10
✅ Successful: 9
❌ Failed: 1
📋 Available proxies: 5
==================================================
✨ All processes completed!
```

---

## Error Codes

| Code | Meaning |
|------|---------|
| `200` | Claim successful |
| `600001` | Already claimed in last 24 hours |
| `600011` | Turnstile verification failed |
| `500` + `余额不足` | Faucet empty — bot stops |

---

## Notes

- The faucet allows **one claim per wallet per 24 hours**
- Each claim is **0.1 SPC**
- 2Captcha charges per solved CAPTCHA — ensure you have sufficient balance
- Private keys in `wallets_created.json` are stored in plaintext — keep the file secure

---

## Disclaimer

Use at your own risk. This tool is for educational purposes only.

---

## Links

- 🌐 [SimpleChain Faucet](https://www.simplechain.com/developer/faucet)
- 🔑 [2Captcha](https://2captcha.com)
- 💬 [Telegram Community](https://t.me/AirDropXDevs)
- 👤 [GitHub: mejri02](https://github.com/mejri02)
