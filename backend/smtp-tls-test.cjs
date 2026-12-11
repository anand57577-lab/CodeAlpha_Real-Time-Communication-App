
const net = require("node:net");
const tls = require("node:tls");

const socket = net.connect({
    host: "smtp.gmail.com",
    port: 587,
});

let stage = 0;

socket.on("connect", () => {
    console.log("1. TCP connection successful");
});

socket.on("data", (data) => {
    const response = data.toString();
    console.log("SMTP:", response.trim());

    if (stage === 0 && response.startsWith("220 ")) {
        stage = 1;
        socket.write("EHLO meetly.local\r\n");
    }
    else if (stage === 1 && response.includes("250 ")) {
        stage = 2;
        socket.write("STARTTLS\r\n");
    }
    else if (stage === 2 && response.includes("220 ")) {
        stage = 3;

        console.log("\n2. Gmail accepted STARTTLS");
        console.log("3. Starting TLS handshake...\n");

        socket.removeAllListeners("data");

        const secureSocket = tls.connect({
            socket,
            servername: "smtp.gmail.com",
            rejectUnauthorized: true,
            minVersion: "TLSv1.2",
        });

        secureSocket.on("secureConnect", () => {
            console.log("\nTLS diagnostic completed");

            console.log("Authorized:", secureSocket.authorized);
            console.log("Authorization error:", secureSocket.authorizationError);

            let cert = secureSocket.getPeerCertificate(true);
            const seen = new Set();

            while (cert && cert.fingerprint256 && !seen.has(cert.fingerprint256)) {
                seen.add(cert.fingerprint256);

                console.log("\nCertificate:");
                console.log("Subject:", cert.subject);
                console.log("Issuer:", cert.issuer);
                console.log("Fingerprint:", cert.fingerprint256);

                cert = cert.issuerCertificate;
            }

            secureSocket.end();
        });
        secureSocket.on("error", (error) => {
            console.error("TLS handshake failed:", error.message);
            console.error("Error code:", error.code);
        });
    }
});

socket.on("error", (error) => {
    console.error("SMTP connection failed:", error.message);
});
