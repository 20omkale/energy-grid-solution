const axios = require('axios');
const crypto = require('crypto');

// Setup configuration based on the assignment requirements
const CONFIG = {
    baseUrl: 'http://localhost:3000',
    endpoint: '/device/real/query',
    token: 'interview_token_123', // Token from instructions.md
    totalDevices: 500,
    batchSize: 10, // Max allowed is 10 per request
    rateLimitMs: 1100, // Strict 1s limit
};

// Simple helper to pause execution when needed
const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

// Helper to generate the MD5 signature
// The server expects: MD5( URL + Token + Timestamp )
function createSignature(path, token, timestamp) {
    const data = path + token + timestamp; 
    return crypto.createHash('md5').update(data).digest('hex');
}

async function startAggregation() {
    console.log(`Starting job: Fetching data for ${CONFIG.totalDevices} devices...`);
    
    const results = [];
    let lastRequestTime = 0;

    // Iterate through all devices in chunks (batches) of 10
    for (let i = 0; i < CONFIG.totalDevices; i += CONFIG.batchSize) {
        
        // --- Rate Limiting Strategy ---
        // Instead of a hard 1-second sleep, I check how much time has actually passed.
        // This is more efficient because if the request took 200ms, I only wait 800ms.
        const now = Date.now();
        const timeSinceLastRequest = now - lastRequestTime;
        
        // If we are too fast, wait the remaining time + a small 50ms buffer to be safe
        if (lastRequestTime !== 0 && timeSinceLastRequest < CONFIG.rateLimitMs) {
            const waitTime = (CONFIG.rateLimitMs - timeSinceLastRequest) + 50;
            await sleep(waitTime);
        }

        // Generate the Serial Numbers for the current batch on the fly
        // e.g., ["SN-000", "SN-001", ...]
        const batchSNs = [];
        const limit = Math.min(i + CONFIG.batchSize, CONFIG.totalDevices);
        for (let j = i; j < limit; j++) {
            batchSNs.push(`SN-${String(j).padStart(3, '0')}`);
        }

        // Prepare headers for auth
        const currentTimestamp = Date.now().toString();
        const signature = createSignature(CONFIG.endpoint, CONFIG.token, currentTimestamp);

        try {
            console.log(`Processing batch starting at index ${i}...`);
            
            // Mark the time right before sending to sync with server logic
            lastRequestTime = Date.now(); 

            const response = await axios.post(
                `${CONFIG.baseUrl}${CONFIG.endpoint}`,
                { sn_list: batchSNs },
                {
                    headers: {
                        'timestamp': currentTimestamp,
                        'signature': signature,
                        'Content-Type': 'application/json'
                    }
                }
            );

            // If we got data back, add it to our main list
            if (response.data && response.data.data) {
                results.push(...response.data.data);
            }

        } catch (err) {
            // Handle errors gracefully so the script doesn't crash on a single failed batch
            if (err.response) {
                console.error(`Request failed with status ${err.response.status}: ${err.response.data.error}`);
            } else {
                console.error(`Network error: ${err.message}`);
            }
        }
    }

    // Done! Print the summary.
    console.log('\nAggregation finished successfully.');
    console.log(`Total records collected: ${results.length}`);
    
    // Just printing the first couple of records to verify the format
    if (results.length > 0) {
        console.log('Sample Data:', results.slice(0, 2));
    }
}

// Kick off the process
startAggregation();