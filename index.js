const axios = require('axios');
const { ethers } = require('ethers');
const fs = require('fs');
const readline = require('readline');
const { HttpsProxyAgent } = require('https-proxy-agent');
const { SocksProxyAgent } = require('socks-proxy-agent');

// ============================================
// CONFIGURATION
// ============================================
const CONFIG = {
    FAUCET_API: 'https://www.simplechain.com/api/front/walletClaimRecord/save',
    TURNSTILE_SITE_KEY: '0x4AAAAAADqBTU2jemlADVj4',
    PAGE_URL: 'https://www.simplechain.com/developer/faucet',
    DELAY_BETWEEN_CLAIMS: 5,
    CLAIM_AMOUNT: '0.1',
    RPC_URL: 'https://rpc.simplechain.com'
};

// ============================================
// USER-AGENT LIST
// ============================================
const USER_AGENTS = [
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/119.0.0.0 Safari/537.36',
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:109.0) Gecko/20100101 Firefox/121.0',
    'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.1 Safari/605.1.15',
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36 OPR/106.0.0.0'
];

// ============================================
// PROXY MANAGER
// ============================================
class ProxyManager {
    constructor() {
        this.proxies = [];
        this.currentIndex = 0;
        this.loadProxies();
    }

    loadProxies() {
        try {
            if (fs.existsSync('proxy.txt')) {
                const data = fs.readFileSync('proxy.txt', 'utf8');
                this.proxies = data.split('\n')
                    .map(line => line.trim())
                    .filter(line => line && !line.startsWith('#'));
                
                if (this.proxies.length > 0) {
                    console.log(`✅ Loaded ${this.proxies.length} proxies from proxy.txt`);
                }
            } else {
                console.log('⚠️ proxy.txt not found. Using direct connection.');
            }
        } catch (error) {
            console.log('⚠️ No proxies loaded');
        }
    }

    getNextProxy() {
        if (this.proxies.length === 0) return null;
        const proxy = this.proxies[this.currentIndex];
        this.currentIndex = (this.currentIndex + 1) % this.proxies.length;
        return proxy;
    }

    getProxyAgent(proxyString) {
        if (!proxyString) return null;
        
        try {
            let proxyUrl = proxyString;
            if (!proxyString.includes('://')) {
                proxyUrl = `http://${proxyString}`;
            }
            
            const url = new URL(proxyUrl);
            
            if (url.protocol === 'socks5:' || url.protocol === 'socks4:') {
                return new SocksProxyAgent(proxyUrl);
            } else {
                return new HttpsProxyAgent(proxyUrl);
            }
        } catch (error) {
            console.error(`❌ Invalid proxy format: ${proxyString}`);
            return null;
        }
    }
}

// ============================================
// MAIN BOT CLASS
// ============================================
class SimpleChainBot {
    constructor() {
        this.rl = readline.createInterface({
            input: process.stdin,
            output: process.stdout
        });

        this.twoCaptchaApiKey = this.loadApiKey('2captcha.txt');
        if (!this.twoCaptchaApiKey) {
            console.log('❌ Please create 2captcha.txt with your 2Captcha API key');
            process.exit(1);
        }

        this.proxyManager = new ProxyManager();
        this.proxyStats = {
            totalUsed: 0,
            failed: 0,
            success: 0
        };

        this.wallets = [];
        this.recipientAddress = '';
        this.totalClaimed = 0;
        this.failedWallets = [];
        this.sendOnly = false;
    }

    loadApiKey(filename) {
        try {
            if (!fs.existsSync(filename)) {
                console.log(`❌ ${filename} not found!`);
                return null;
            }
            const apiKey = fs.readFileSync(filename, 'utf8').trim();
            if (!apiKey || apiKey.length < 10) {
                console.log(`❌ Invalid API key in ${filename}`);
                return null;
            }
            console.log(`✅ Loaded API key from ${filename}`);
            return apiKey;
        } catch (error) {
            console.error(`❌ Error loading ${filename}:`, error.message);
            return null;
        }
    }

    getRandomUserAgent() {
        return USER_AGENTS[Math.floor(Math.random() * USER_AGENTS.length)];
    }

    async fetchWithProxy(url, options = {}, proxyString = null) {
        const userAgent = this.getRandomUserAgent();
        let agent = null;
        
        if (proxyString) {
            agent = this.proxyManager.getProxyAgent(proxyString);
            this.proxyStats.totalUsed++;
            if (agent) {
                console.log(`🌐 Using proxy: ${proxyString}`);
            }
        }

        const fetchOptions = {
            ...options,
            headers: {
                'user-agent': userAgent,
                'accept': 'application/json, text/plain, */*',
                'accept-language': 'en-US,en;q=0.9',
                'accept-encoding': 'gzip, deflate, br',
                'origin': 'https://www.simplechain.com',
                'referer': 'https://www.simplechain.com/developer/faucet',
                ...options.headers
            }
        };

        if (agent) {
            fetchOptions.agent = agent;
        }

        try {
            const response = await fetch(url, fetchOptions);
            this.proxyStats.success++;
            return response;
        } catch (error) {
            this.proxyStats.failed++;
            console.log(`⚠️ Proxy failed: ${error.message}`);
            console.log('🔄 Retrying without proxy...');
            return await fetch(url, {
                ...fetchOptions,
                agent: null
            });
        }
    }

    loadWallets() {
        try {
            if (!fs.existsSync('wallets_created.json')) {
                console.log('❌ wallets_created.json not found!');
                return [];
            }
            const data = JSON.parse(fs.readFileSync('wallets_created.json', 'utf8'));
            return data.wallets || [];
        } catch (error) {
            console.error('❌ Error loading wallets:', error.message);
            return [];
        }
    }

    loadRecipientAddress() {
        try {
            if (!fs.existsSync('recipient.txt')) {
                console.log('❌ recipient.txt not found!');
                return null;
            }
            const address = fs.readFileSync('recipient.txt', 'utf8').trim();
            if (!ethers.isAddress(address)) {
                console.log('❌ Invalid recipient address!');
                return null;
            }
            return address;
        } catch (error) {
            console.error('❌ Error loading recipient:', error.message);
            return null;
        }
    }

    // ============================================
    // SOLVE TURNSTILE WITH SPECIFIC PROXY
    // ============================================
    async solveTurnstile(proxyString) {
        console.log(`🎯 Solving Turnstile...`);
        
        let agent = null;
        if (proxyString) {
            agent = this.proxyManager.getProxyAgent(proxyString);
        }

        try {
            const createResponse = await axios.post('https://api.2captcha.com/createTask', {
                clientKey: this.twoCaptchaApiKey,
                task: {
                    type: 'TurnstileTaskProxyless',
                    websiteURL: CONFIG.PAGE_URL,
                    websiteKey: CONFIG.TURNSTILE_SITE_KEY
                }
            }, {
                httpsAgent: agent,
                httpAgent: agent,
                timeout: 30000
            });

            if (createResponse.data.errorId !== 0) {
                throw new Error(`2Captcha error: ${createResponse.data.errorDescription}`);
            }

            const taskId = createResponse.data.taskId;

            let attempts = 0;
            const maxAttempts = 30;

            while (attempts < maxAttempts) {
                await new Promise(resolve => setTimeout(resolve, 3000));

                const resultResponse = await axios.post('https://api.2captcha.com/getTaskResult', {
                    clientKey: this.twoCaptchaApiKey,
                    taskId: taskId
                }, {
                    httpsAgent: agent,
                    httpAgent: agent,
                    timeout: 30000
                });

                if (resultResponse.data.status === 'ready') {
                    return resultResponse.data.solution.token;
                }

                attempts++;
            }

            throw new Error('Timeout waiting for Turnstile solution');

        } catch (error) {
            console.error('❌ Failed to solve Turnstile:', error.message);
            return null;
        }
    }

    // ============================================
    // CLAIM FAUCET - GETS FRESH TOKEN EACH TIME
    // ============================================
    async claimFaucet(privateKey, walletIndex, total) {
        let wallet;
        let walletAddress;

        try {
            wallet = new ethers.Wallet(privateKey);
            walletAddress = wallet.address;
        } catch (err) {
            console.log(`❌ [${walletIndex}/${total}] Invalid private key`);
            return false;
        }

        console.log(`\n🔄 [${walletIndex}/${total}] Processing: ${walletAddress}`);

        // Get a FRESH proxy for this wallet
        const proxyString = this.proxyManager.getNextProxy();
        
        // Get a FRESH Turnstile token for this wallet
        const turnstileToken = await this.solveTurnstile(proxyString);
        if (!turnstileToken) {
            console.log(`❌ Failed to get Turnstile token for ${walletAddress}`);
            this.failedWallets.push(walletAddress);
            return false;
        }

        console.log(`✅ Got fresh token: ${turnstileToken.substring(0, 30)}...`);

        // CORRECT PAYLOAD FORMAT
        const payload = {
            walletAddress: walletAddress,
            tokenType: 1,
            claimAmount: CONFIG.CLAIM_AMOUNT,
            network: "production",
            turnstileToken: turnstileToken
        };

        try {
            const response = await this.fetchWithProxy(
                CONFIG.FAUCET_API,
                {
                    method: 'POST',
                    headers: {
                        'content-type': 'application/json'
                    },
                    body: JSON.stringify(payload)
                },
                proxyString
            );

            const data = await response.json();

            if (data.code === 200) {
                console.log(`✅ SUCCESS - ${walletAddress}`);
                console.log(`   Tx: ${data.data?.txHash || 'N/A'}`);
                this.totalClaimed++;
                return true;
            } else if (data.code === 600001) {
                console.log(`⏳ Already claimed in last 24 hours`);
                return false;
            } else if (data.code === 600011) {
                console.log(`❌ Turnstile verification failed (600011)`);
                return false;
            } else if (data.code === 500 && data.message?.includes('余额不足')) {
                console.log(`❌ Faucet empty! Stopping...`);
                return 'empty';
            } else {
                console.log(`❌ FAILED - ${walletAddress}`);
                console.log(`   Code: ${data.code}, Message: ${data.message || JSON.stringify(data)}`);
                this.failedWallets.push(walletAddress);
                return false;
            }

        } catch (error) {
            console.log(`❌ Error: ${error.message}`);
            this.failedWallets.push(walletAddress);
            return false;
        }
    }

    // ============================================
    // ✅ SEND TO RECIPIENT WITH GAS HANDLING
    // ============================================
    async sendToRecipient(privateKey, recipientAddress) {
        try {
            const provider = new ethers.JsonRpcProvider(CONFIG.RPC_URL);
            const wallet = new ethers.Wallet(privateKey, provider);

            const balance = await provider.getBalance(wallet.address);
            
            // Get gas estimate
            const gasEstimate = 21000n;
            const feeData = await provider.getFeeData();
            const gasPrice = feeData.gasPrice || 0n;
            const gasCost = gasEstimate * gasPrice;
            
            // Calculate max sendable amount (balance - gas cost)
            const maxSendable = balance - gasCost;
            
            if (maxSendable <= 0n) {
                const balanceEth = ethers.formatEther(balance);
                console.log(`⚠️ Insufficient balance in ${wallet.address} (balance: ${balanceEth} SPC, need gas: ${ethers.formatEther(gasCost)} SPC)`);
                return false;
            }

            // Send the FULL balance minus gas cost
            const amountInEther = ethers.formatEther(maxSendable);
            console.log(`📤 Sending ${amountInEther} SPC from ${wallet.address} to ${recipientAddress}`);
            
            const tx = await wallet.sendTransaction({
                to: recipientAddress,
                value: maxSendable,
                gasLimit: gasEstimate,
                gasPrice: gasPrice
            });

            console.log(`   Tx: ${tx.hash}`);
            await tx.wait(1);
            console.log(`✅ Transaction confirmed!`);
            return true;

        } catch (error) {
            console.error(`❌ Failed to send: ${error.message}`);
            return false;
        }
    }

    // ============================================
    // SEND ONLY MODE - Skip claiming, just send
    // ============================================
    async sendOnlyMode() {
        console.log('\n📤 SEND ONLY MODE - Sending all funds from wallets to recipient...\n');

        this.wallets = this.loadWallets();
        if (this.wallets.length === 0) {
            console.log('❌ No wallets found. Please create wallets first (Option 1).');
            return;
        }

        this.recipientAddress = this.loadRecipientAddress();
        if (!this.recipientAddress) {
            console.log('❌ Please create recipient.txt with your target address.');
            return;
        }

        console.log(`📊 Loaded ${this.wallets.length} wallets`);
        console.log(`📤 Recipient: ${this.recipientAddress}\n`);

        let sentCount = 0;
        let totalSent = 0n;

        for (let i = 0; i < this.wallets.length; i++) {
            const wallet = this.wallets[i];
            console.log(`\n🔄 [${i + 1}/${this.wallets.length}] Processing: ${wallet.address}`);
            
            // Use proxy for each send
            const proxyString = this.proxyManager.getNextProxy();
            
            try {
                const provider = new ethers.JsonRpcProvider(CONFIG.RPC_URL);
                const ethWallet = new ethers.Wallet(wallet.privateKey, provider);

                const balance = await provider.getBalance(ethWallet.address);
                
                // Get gas estimate
                const gasEstimate = 21000n;
                const feeData = await provider.getFeeData();
                const gasPrice = feeData.gasPrice || 0n;
                const gasCost = gasEstimate * gasPrice;
                
                const maxSendable = balance - gasCost;
                
                if (maxSendable <= 0n) {
                    const balanceEth = ethers.formatEther(balance);
                    console.log(`⚠️ Insufficient balance (${balanceEth} SPC) - need ${ethers.formatEther(gasCost)} SPC for gas`);
                    continue;
                }

                const amountInEther = ethers.formatEther(maxSendable);
                console.log(`📤 Sending ${amountInEther} SPC to ${this.recipientAddress}`);
                
                const tx = await ethWallet.sendTransaction({
                    to: this.recipientAddress,
                    value: maxSendable,
                    gasLimit: gasEstimate,
                    gasPrice: gasPrice
                });

                console.log(`   Tx: ${tx.hash}`);
                await tx.wait(1);
                console.log(`✅ Confirmed!`);
                
                sentCount++;
                totalSent += maxSendable;

            } catch (error) {
                console.error(`❌ Failed: ${error.message}`);
            }

            if (i < this.wallets.length - 1) {
                const delay = 2 + Math.random() * 2;
                console.log(`⏳ Waiting ${delay.toFixed(1)} seconds...`);
                await this.sleep(delay * 1000);
            }
        }

        console.log('\n' + '='.repeat(50));
        console.log('📊 SEND ONLY SUMMARY');
        console.log('='.repeat(50));
        console.log(`✅ Sent: ${sentCount}/${this.wallets.length} wallets`);
        console.log(`💰 Total sent: ${ethers.formatEther(totalSent)} SPC`);
        console.log(`📤 Recipient: ${this.recipientAddress}`);
        console.log('='.repeat(50));
        console.log('✨ All done!');
    }

    showProxyStats() {
        console.log('\n' + '='.repeat(50));
        console.log('📊 PROXY STATISTICS');
        console.log('='.repeat(50));
        console.log(`🌐 Total proxy requests: ${this.proxyStats.totalUsed}`);
        console.log(`✅ Successful: ${this.proxyStats.success}`);
        console.log(`❌ Failed: ${this.proxyStats.failed}`);
        console.log(`📋 Available proxies: ${this.proxyManager.proxies.length}`);
        console.log('='.repeat(50));
    }

    askQuestion(query) {
        return new Promise(resolve => this.rl.question(query, resolve));
    }

    sleep(ms) {
        return new Promise(resolve => setTimeout(resolve, ms));
    }

    generateRandomPrivateKey() {
        const wallet = ethers.Wallet.createRandom();
        return {
            privateKey: wallet.privateKey,
            address: wallet.address
        };
    }

    async createWallets() {
        const count = parseInt(await this.askQuestion('How many wallets to create? '));

        if (isNaN(count) || count <= 0) {
            console.log('❌ Invalid number!');
            return [];
        }

        const wallets = [];
        console.log('\n🔄 Generating wallets...\n');

        for (let i = 0; i < count; i++) {
            const wallet = this.generateRandomPrivateKey();
            wallets.push(wallet);
            console.log(`✅ Wallet ${i+1}: ${wallet.address}`);
        }

        const walletData = {
            created: new Date().toISOString(),
            count: wallets.length,
            wallets: wallets
        };

        fs.writeFileSync('wallets_created.json', JSON.stringify(walletData, null, 2));

        console.log(`\n💾 Saved ${wallets.length} wallets to wallets_created.json`);
        console.log('📝 Save these private keys securely!\n');

        return wallets;
    }

    async showMenu() {
        console.log('\n' + '='.repeat(60));
        console.log('   SIMPLECHAIN BOT - AUTO CLAIM & SEND');
        console.log('='.repeat(60));
        console.log('1️⃣  Create new wallets');
        console.log('2️⃣  Claim faucet & send to recipient');
        console.log('3️⃣  Send only (skip claiming)');
        console.log('4️⃣  Show proxy stats');
        console.log('5️⃣  Exit');
        console.log('='.repeat(60));

        const choice = await this.askQuestion('Select option: ');
        return choice.trim();
    }

    async run() {
        try {
            const choice = await this.showMenu();

            if (choice === '1') {
                await this.createWallets();
                this.rl.close();

            } else if (choice === '2') {
                // Claim + Send
                this.wallets = this.loadWallets();
                if (this.wallets.length === 0) {
                    console.log('❌ No wallets found. Please create wallets first (Option 1).');
                    this.rl.close();
                    return;
                }

                this.recipientAddress = this.loadRecipientAddress();
                if (!this.recipientAddress) {
                    console.log('❌ Please create recipient.txt with your target address.');
                    this.rl.close();
                    return;
                }

                console.log(`\n📊 Loaded ${this.wallets.length} wallets`);
                console.log(`📤 Recipient: ${this.recipientAddress}\n`);

                console.log('🚀 Starting faucet claims (fresh token for each wallet)...\n');

                let shouldContinue = true;
                for (let i = 0; i < this.wallets.length; i++) {
                    const wallet = this.wallets[i];
                    const result = await this.claimFaucet(
                        wallet.privateKey,
                        i + 1,
                        this.wallets.length
                    );

                    if (result === 'empty') {
                        shouldContinue = false;
                        break;
                    }

                    if (i < this.wallets.length - 1) {
                        const delay = CONFIG.DELAY_BETWEEN_CLAIMS + Math.random() * 3;
                        console.log(`\n⏳ Waiting ${delay.toFixed(1)} seconds...`);
                        await this.sleep(delay * 1000);
                    }
                }

                // Send funds to recipient
                if (shouldContinue && this.totalClaimed > 0) {
                    console.log(`\n📤 Sending funds to recipient...`);

                    let sentCount = 0;
                    let totalSent = 0n;

                    for (const wallet of this.wallets) {
                        const success = await this.sendToRecipient(
                            wallet.privateKey,
                            this.recipientAddress
                        );
                        if (success) sentCount++;

                        if (sentCount < this.wallets.length) {
                            const delay = 2 + Math.random() * 2;
                            console.log(`⏳ Waiting ${delay.toFixed(1)} seconds...`);
                            await this.sleep(delay * 1000);
                        }
                    }

                    console.log(`\n✅ Sent ${sentCount}/${this.wallets.length} wallets to recipient`);
                }

                console.log('\n' + '='.repeat(50));
                console.log('📊 FINAL SUMMARY');
                console.log('='.repeat(50));
                console.log(`✅ Successfully claimed: ${this.totalClaimed}/${this.wallets.length}`);
                console.log(`❌ Failed: ${this.failedWallets.length}/${this.wallets.length}`);
                if (this.failedWallets.length > 0) {
                    console.log(`   Failed wallets: ${this.failedWallets.join(', ')}`);
                }
                this.showProxyStats();
                console.log('='.repeat(50));
                console.log('✨ All processes completed!');

                this.rl.close();

            } else if (choice === '3') {
                // ✅ SEND ONLY MODE
                await this.sendOnlyMode();
                this.rl.close();

            } else if (choice === '4') {
                this.showProxyStats();
                this.rl.close();

            } else if (choice === '5') {
                console.log('👋 Goodbye!');
                this.rl.close();

            } else {
                console.log('❌ Invalid option!');
                this.rl.close();
            }

        } catch (error) {
            console.error('❌ Error:', error.message);
            this.rl.close();
        }
    }
}

// ============================================
// START THE BOT
// ============================================
const bot = new SimpleChainBot();
bot.run().catch(console.error);