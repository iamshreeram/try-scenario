/* Packet City lessons: netx track, group b (NX05-NX08). ASCII only. */
(window.SRE_LESSONS = window.SRE_LESSONS || []).push(...[
  {
    id: 'NX05',
    module: 'netx',
    track: 'netx',
    order: 5,
    title: 'The TLS 1.3 handshake: a Sealed envelope in one round trip',
    level: 'core',
    minutes: 7,
    hook: '02:40 pager: the nightly sync job now spends 300 ms more on every new connection. CPU is idle and the network graphs look clean.',
    analogy: {
      uses: ['tls', 'handshake', 'cert', 'latency'],
      story: 'A caller reaches the gate of the far city and knocks. Both sides do Knock, answer, confirm, and the far side shows an ID badge stamped by a notary. Then they agree on a key and wrap the talk in a Sealed envelope. Each trip costs Travel time, so the knocks add up.',
      limits: 'The picture hides the key maths: a Sealed envelope is a real cipher with a real key exchange, and the badge check is a signature check. Real travel time depends on distance and queues, not on a neat count of trips.'
    },
    bigIdea: 'After TCP connects, TLS 1.3 needs one more round trip to agree on keys, so a new HTTPS connection is ready for its first request after about two round trips in total.',
    diagram: {
      title: 'Four steps of a TLS 1.3 handshake',
      alt: 'Four boxes left to right: the client sends ClientHello, the server answers with ServerHello and its certificate, the client checks the certificate and sends Finished, then requests flow inside the encrypted channel.',
      spec: {
        w: 880,
        h: 200,
        nodes: [
          { id: 'c1', x: 20, y: 70, w: 130, h: 60, label: 'Client', sub: 'knock', kind: 'actor' },
          { id: 's', x: 260, y: 70, w: 130, h: 60, label: 'Server', sub: 'answer + cert', kind: 'core' },
          { id: 'c2', x: 500, y: 70, w: 130, h: 60, label: 'Client', sub: 'checks the cert', kind: 'tool' },
          { id: 'd', x: 740, y: 70, w: 130, h: 60, label: 'Requests', sub: 'sealed envelope', kind: 'good' }
        ],
        edges: [
          { from: 'c1', to: 's', label: 'ClientHello' },
          { from: 's', to: 'c2', label: 'ServerHello' },
          { from: 'c2', to: 'd', label: 'Finished' }
        ]
      }
    },
    diagram2: {
      title: 'The name check fails',
      alt: 'Four boxes left to right: the client sends ClientHello, the server shows a certificate for another name, the client refuses it as a warning, and the handshake ends as a warning before any request is sent. The last edge is dashed.',
      spec: {
        w: 880,
        h: 200,
        nodes: [
          { id: 'c', x: 20, y: 70, w: 130, h: 60, label: 'Client', sub: 'wants site A', kind: 'actor' },
          { id: 's', x: 260, y: 70, w: 130, h: 60, label: 'Server', sub: 'shows cert for B', kind: 'core' },
          { id: 'w', x: 500, y: 70, w: 130, h: 60, label: 'Client refuses', sub: 'wrong name', kind: 'warn' },
          { id: 'x', x: 740, y: 70, w: 130, h: 60, label: 'Handshake ends', sub: 'no request sent', kind: 'warn' }
        ],
        edges: [
          { from: 'c', to: 's', label: 'ClientHello' },
          { from: 's', to: 'w', label: 'certificate' },
          { from: 'w', to: 'x', label: 'stop', style: 'dashed' }
        ]
      }
    },
    flow: [
      { t: 'Knock with ClientHello', d: 'The client first opens a TCP connection, which costs one round trip. Then it sends ClientHello: the TLS versions it speaks, a key share, and the name it wants (SNI).' },
      { t: 'Server answers with its key and badge', d: 'ServerHello carries the server key share. The certificate, the ID badge, follows so the client can check who is talking.' },
      { t: 'Client checks the badge and finishes', d: 'The client checks the certificate chain and the name, works out the shared keys, and sends Finished. Both sides can now encrypt.' },
      { t: 'Requests flow inside the envelope', d: 'Application data is encrypted from here on. About two round trips have passed since the connection started, counting the TCP knock.' }
    ],
    useCase: {
      title: 'Find the slow step in a new connection',
      scenario: 'A nightly sync job calls an internal API 2,000 times per run, and each call opens a new HTTPS connection. After a change, every new connection takes 300 ms longer before its first byte. The CPU is idle and the link looks clean. You want to see which step costs the time, using read-only checks only.',
      walkthrough: [
        {
          say: 'Time one new connection. Each number the write-out prints is cumulative from the start of the request, so one step costs the difference from the number before it.',
          cmd: { c: "curl -o /dev/null -sS -w 'dns %{time_namelookup} tcp %{time_connect} tls %{time_appconnect}\\n' https://example.com", d: 'Sends the output to /dev/null and prints DNS, TCP and TLS times in seconds. -sS hides progress but keeps errors.', priv: 'none', effect: 'read-only' },
          expect: 'Illustrative: dns 0.021 tcp 0.066 tls 0.366. The TLS step alone is 0.366 minus 0.066, so 0.300 s.',
          illustrative: true
        },
        {
          say: 'Confirm which TLS version and cipher the server picked. The short summary stops once the handshake is done.',
          cmd: { c: 'timeout 10 openssl s_client -connect example.com:443 -servername example.com -brief < /dev/null', d: 'Opens TLS to port 443 and prints a summary. timeout 10 stops it after 10 seconds. -servername sends the SNI name. The redirection closes input so the tool exits after the handshake.', priv: 'none', effect: 'read-only' },
          expect: 'Illustrative: a Protocol version line that says TLSv1.3 and a Ciphersuite line.',
          illustrative: true
        },
        {
          say: 'Look at the handshake log. Lines that start with an asterisk describe TLS steps. -I asks for headers only.',
          cmd: { c: 'curl -vI https://example.com', d: 'Verbose HEAD request that shows the TLS steps as lines starting with an asterisk.', priv: 'none', effect: 'read-only' },
          expect: 'Illustrative: a line such as SSL connection using TLSv1.3.',
          illustrative: true
        },
        {
          say: 'Read the result. A normal tcp step with a slow tls step points at the handshake or at the server answering it. It does not prove the cause yet: check the server side next, and do not switch TLS off.'
        },
        {
          say: 'Do the arithmetic before you act: 2,000 connections times 0.3 s is 600 s, so the job loses about 10 minutes per run.'
        }
      ]
    },
    commands: [
      { c: "curl -o /dev/null -sS -w 'dns %{time_namelookup} tcp %{time_connect} tls %{time_appconnect}\\n' https://example.com", d: 'Cumulative DNS, TCP and TLS times for one request. Subtract neighbours to get each step.', priv: 'none', effect: 'read-only' },
      { c: 'timeout 10 openssl s_client -connect example.com:443 -servername example.com -brief < /dev/null', d: 'Short TLS summary: protocol version and cipher. timeout 10 bounds the run.', priv: 'none', effect: 'read-only' },
      { c: 'curl -vI https://example.com', d: 'Verbose headers-only request. The asterisk lines show the TLS handshake.', priv: 'none', effect: 'read-only' }
    ],
    pitfalls: [
      'Blaming TLS for every slow first request. DNS and TCP happen first, so a slow path shows up in the dns or tcp numbers, not in tls.',
      'Counting TLS 1.3 as one round trip in total. Before the first request there are about two: TCP first, then the TLS handshake. TLS 1.2 needs one more.',
      'Turning off certificate checks (for example curl -k) to make an error go away. That removes the very check the handshake exists for.'
    ],
    recap: [
      'After TCP connects, TLS 1.3 needs one more round trip to agree on keys.',
      'The server proves its name with a certificate, and the client checks it before any request is sent.',
      'curl write-out times are cumulative: subtract neighbours to see the cost of each step.'
    ],
    practice: [],
    sources: [
      { title: 'RFC 8446: The Transport Layer Security (TLS) Protocol Version 1.3', url: 'https://www.rfc-editor.org/rfc/rfc8446' },
      { title: 'curl manual: write-out variables and options', url: 'https://curl.se/docs/manpage.html' }
    ],
    check: [
      {
        q: 'Curl shows tcp at 0.045 s and tls at 0.345 s, both cumulative. The API is slow only on new connections. What is the most useful next step?',
        options: [
          'Restart the DNS resolver, because TLS always waits on DNS.',
          'Add more CPU cores, because a handshake is only a computing job.',
          'Run a read-only handshake check with openssl s_client or curl -v to see the TLS version and where the time goes.',
          'Turn off certificate checks so the handshake finishes faster.'
        ],
        answer: 2,
        why: 'The TLS step alone is 0.345 minus 0.045, so 0.300 s, and a read-only handshake check shows the protocol in use. DNS is already finished before the tls number starts, so restarting it does not touch this step. Turning off checks removes protection and does not explain the time.'
      },
      {
        q: 'Your batch client opens a new HTTPS connection for each of 5,000 short calls to one API. Which change is the most defensible fix?',
        options: [
          'Reuse connections with keep-alive so later calls skip TCP and TLS setup.',
          'Send the calls over plain HTTP on port 80 to avoid the handshake.',
          'Put the access token in the URL so the server skips the certificate check.',
          'Lower the TLS version to 1.0 because it needs fewer round trips.'
        ],
        answer: 0,
        why: 'Keep-alive pays the TCP and TLS setup once and sends many requests on the same connection. Plain HTTP removes the protection, and old TLS versions are unsafe; neither is a fix. A token in the URL leaks the secret and does not skip any check.'
      },
      {
        q: 'Only one hostname fails the handshake from your new client. The client sent that hostname as SNI, and the certificate lists other names. What does this point to?',
        options: [
          'A slow disk on the client machine.',
          'A clock that runs too fast on the server.',
          'A tracing tool dropping packets on the client.',
          'A name mismatch: the server shows a certificate that does not cover the requested name.'
        ],
        answer: 3,
        why: 'The client compares the SNI name with the names on the certificate, and a mismatch stops the handshake. A slow disk or a dropped trace does not produce a name error. A clock problem shows up as a date error such as not yet valid or expired, not as a wrong name.'
      }
    ],
    tags: ['tls', 'handshake', 'netx']
  },
  {
    id: 'NX06',
    module: 'netx',
    track: 'netx',
    order: 6,
    title: 'Certificates and PKI: who vouches for the badge',
    level: 'core',
    minutes: 8,
    hook: '09:05 chat from the partner team: our API calls fail with unable to get local issuer certificate, yet their browser test works fine. Who is wrong?',
    analogy: {
      uses: ['cert', 'ca', 'certchain'],
      story: 'A business needs an ID badge. The City notary office checks the papers and stamps the badge, and visitors trust it because they trust that stamp. In bigger cases the stamp comes through a Chain of notary endorsements: the business badge is stamped by a branch notary, whose badge is stamped by the head notary.',
      limits: 'A real certificate is a signed data file with a public key, and the notary is a key pair, not a person. Revocation and date checks run in software, so the picture makes them look more manual than they are.'
    },
    bigIdea: 'A certificate binds a name to a public key and carries a signature from a CA. A client trusts it only if the chain leads to a root in its trust store, the name matches, and today is inside the validity dates.',
    diagram: {
      title: 'A chain from root to leaf',
      alt: 'Four boxes left to right: a root CA in the trust store signs an intermediate, the intermediate signs the leaf certificate for the server name, and the leaf is presented to the client, which checks the chain.',
      spec: {
        w: 830,
        h: 200,
        nodes: [
          { id: 'root', x: 20, y: 70, w: 130, h: 60, label: 'Root CA', sub: 'in trust store', kind: 'store' },
          { id: 'int', x: 240, y: 70, w: 130, h: 60, label: 'Intermediate', sub: 'signs leaf', kind: 'core' },
          { id: 'leaf', x: 460, y: 70, w: 130, h: 60, label: 'Leaf cert', sub: 'www.example.com', kind: 'good' },
          { id: 'cli', x: 680, y: 70, w: 130, h: 60, label: 'Client', sub: 'checks the chain', kind: 'actor' }
        ],
        edges: [
          { from: 'root', to: 'int', label: 'signs' },
          { from: 'int', to: 'leaf', label: 'signs' },
          { from: 'leaf', to: 'cli', label: 'presented' }
        ]
      }
    },
    diagram2: {
      title: 'The intermediate is not sent',
      alt: 'Four boxes left to right: a root CA in the trust store signs an intermediate, but the intermediate is not sent to the client, shown as a dashed warning edge. The leaf is sent alone and the client fails with a warning.',
      spec: {
        w: 830,
        h: 200,
        nodes: [
          { id: 'root', x: 20, y: 70, w: 130, h: 60, label: 'Root CA', sub: 'in trust store', kind: 'store' },
          { id: 'int', x: 240, y: 70, w: 130, h: 60, label: 'Intermediate', sub: 'not sent', kind: 'warn' },
          { id: 'leaf', x: 460, y: 70, w: 130, h: 60, label: 'Leaf cert', sub: 'sent alone', kind: 'core' },
          { id: 'cli', x: 680, y: 70, w: 130, h: 60, label: 'Client fails', sub: 'unable to verify', kind: 'warn' }
        ],
        edges: [
          { from: 'root', to: 'int', label: 'signs' },
          { from: 'int', to: 'leaf', label: 'not sent', style: 'dashed' },
          { from: 'leaf', to: 'cli', label: 'presented' }
        ]
      }
    },
    flow: [
      { t: 'The server shows its badge', d: 'During the handshake the server sends its leaf certificate and, ideally, the intermediate certificates that link it toward a root.' },
      { t: 'The client builds the chain', d: 'The client walks from the leaf up through the intermediate to a root. A root counts only if it is in the client trust store.' },
      { t: 'Name and dates are checked', d: 'The name the client asked for must appear in the Subject Alternative Name list (SAN). The old Common Name is not what modern clients match. Today must fall inside the validity dates.' },
      { t: 'Revocation is a separate question', d: 'A CA can revoke a badge early. Clients may check a CRL (a list), ask OCSP (a query), or use a response the server staples to the handshake. Checking varies by client.' },
      { t: 'A failure gets a named error', d: 'If a step fails, the client refuses. The tool prints a reason such as unable to get local issuer certificate when no trusted root is reached.' }
    ],
    useCase: {
      title: 'Why the partner fails but the browser works',
      scenario: 'The partner renewed its certificate on 20 November. Their API clients now fail with unable to get local issuer certificate, while a browser on your laptop loads the site. Today is 22 November and the leaf expires at 00:00 UTC on 1 December. You want to read the chain, with read-only checks, before you blame either side.',
      walkthrough: [
        {
          say: 'Read the badge: the names, the issuer and the dates. This reads a local file and changes nothing.',
          cmd: { c: 'openssl x509 -in cert.pem -noout -subject -issuer -dates -ext subjectAltName', d: 'cert.pem is a placeholder for the PEM file you saved. Prints subject, issuer, validity dates and the SAN list. -noout skips the encoded body. -ext needs OpenSSL 1.1.1 or newer.', priv: 'none', effect: 'read-only' },
          expect: 'Illustrative: notAfter=Dec 1 00:00:00 2026 GMT and a DNS:www.example.com entry in the SAN list.',
          illustrative: true
        },
        {
          say: 'Fetch the chain the server actually sends. Count the BEGIN CERTIFICATE blocks. One block means the leaf came alone.',
          cmd: { c: 'timeout 10 openssl s_client -connect example.com:443 -servername example.com -showcerts < /dev/null', d: 'Opens TLS to the server and prints every certificate it sends. timeout 10 bounds the run. The redirection closes input after the handshake.', priv: 'none', effect: 'read-only' },
          expect: 'Illustrative: one BEGIN CERTIFICATE block, which means no intermediate was sent.',
          illustrative: true
        },
        {
          say: 'Verify the saved leaf against a file of roots you trust. OK means this certificate chains to a root in that file. An error names the failing step.',
          cmd: { c: 'openssl verify -CAfile ca-bundle.pem cert.pem', d: 'ca-bundle.pem is a placeholder for a file of trusted root certificates. Reads files only; it does not contact the server.', priv: 'none', effect: 'read-only' },
          expect: 'Illustrative: cert.pem: OK, or an error 20 line that says unable to get local issuer certificate.',
          illustrative: true
        },
        {
          say: 'Do the date arithmetic: 22 November to 1 December is 9 days. This is a renewal deadline, not the cause of today error.'
        },
        {
          say: 'Do not trust a working browser as proof. Some browsers can fill in a missing intermediate on their own, while curl and many Java clients do not. The fix is on the server: send the intermediate.'
        }
      ]
    },
    commands: [
      { c: 'openssl x509 -in cert.pem -noout -subject -issuer -dates -ext subjectAltName', d: 'Subject, issuer, validity and SAN of a saved PEM certificate. cert.pem is a placeholder.', priv: 'none', effect: 'read-only' },
      { c: 'openssl verify -CAfile ca-bundle.pem cert.pem', d: 'Checks a saved leaf against a bundle of trusted roots. Reads files only.', priv: 'none', effect: 'read-only' },
      { c: 'timeout 10 openssl s_client -connect example.com:443 -servername example.com -showcerts < /dev/null', d: 'The chain the live server sends. timeout 10 bounds the run.', priv: 'none', effect: 'read-only' },
      { c: 'curl -vI https://example.com', d: 'Shows whether curl verified the chain; the asterisk lines report the result.', priv: 'none', effect: 'read-only' }
    ],
    pitfalls: [
      'Checking only the Common Name. Modern clients match the requested name against the SAN list.',
      'Concluding from a working browser that the server is fine. Some browsers repair a missing intermediate; curl and many libraries do not.',
      'Treating expiry as a soft warning. After the notAfter time, a client that checks dates refuses the badge, at a precise UTC moment.'
    ],
    recap: [
      'A certificate binds a name to a public key and carries a signature from a CA.',
      'A client trusts a chain only if it reaches a root in its trust store, with a matching SAN and valid dates.',
      'A missing intermediate breaks many clients even when the leaf is fine.'
    ],
    practice: [],
    sources: [
      { title: "Let's Encrypt documentation", url: 'https://letsencrypt.org/docs/' },
      { title: 'RFC 5280: Internet X.509 PKI Certificate and CRL Profile', url: 'https://www.rfc-editor.org/rfc/rfc5280' }
    ],
    check: [
      {
        q: 'Your partner says the API works in a browser, but curl fails with unable to get local issuer certificate. The server sends only the leaf. What is the best next step?',
        options: [
          'Tell the partner to install a browser extension that skips certificate checks.',
          'Ask the partner to send the intermediate in the server chain, then recheck with curl or openssl verify.',
          'Add -k to every curl call in your job so the warning stops.',
          'Change your job to call the API over plain HTTP.'
        ],
        answer: 1,
        why: 'The leaf alone cannot be linked to a trusted root, so the server must send the intermediate. Rechecking with curl, which does not repair chains, confirms the fix. Skipping checks with -k or an extension, or moving to plain HTTP, removes protection instead of fixing the chain.'
      },
      {
        q: 'A certificate expires at 00:00 UTC on 1 December. Today is 22 November and monitoring shows 9 days left. Which action is most sensible now?',
        options: [
          'Wait for the first failing request, then renew.',
          'Renew only when a browser shows a warning.',
          'Ignore it, because the badge is still valid today.',
          'Start renewal now and confirm the new end date and the chain before the deadline.'
        ],
        answer: 3,
        why: 'Nine days is enough time to renew and test, so acting now avoids an outage at the expiry instant. Waiting for the first error, relying on a browser warning, or ignoring the date all turn a routine task into an incident.'
      },
      {
        q: 'openssl verify prints OK for cert.pem against your ca-bundle.pem, but your job still fails with that same certificate. What is the most useful reading?',
        options: [
          'The job probably uses a different trust store than the bundle you tested, so compare the two.',
          'The live server is correct, because verify reads it over the network.',
          'The leaf name must match every host the job calls, so the job is wrong.',
          'OK means the certificate has expired, so renew it.'
        ],
        answer: 0,
        why: 'openssl verify reads files only. OK means the certificate chains to a root in the bundle you gave it, and it does not test the live server or the trust store your job uses. The other options claim a network check that did not run, confuse one name with all names, or contradict the meaning of OK.'
      }
    ],
    tags: ['cert', 'pki', 'netx']
  },
  {
    id: 'NX07',
    module: 'netx',
    track: 'netx',
    order: 7,
    title: 'Rotating certificates and mTLS without downtime',
    level: 'core',
    minutes: 8,
    hook: 'Tuesday 14:20 pager: 0.5 percent of checkout calls fail right after the certificate rotation. Nothing was deployed, only the certificate changed.',
    analogy: {
      uses: ['mtls', 'cert', 'sidecar', 'istiod'],
      story: 'Every apartment has a Concierge at every door. Both sides show ID before a parcel moves, and each badge is an ID badge stamped by a notary. The Courier authority HQ issues fresh badges before the old ones expire, and each concierge picks up the new badge without closing its door.',
      limits: 'Real workloads do not carry paper badges, and a rotation can still fail when a reader keeps the old copy in memory. The picture also skips how the Courier authority HQ is itself trusted.'
    },
    bigIdea: 'Short-lived certificates limit the damage of a leak and make rotation routine. Rotation stays invisible only when the new certificate is written before the old one expires and every reader reloads it.',
    diagram: {
      title: 'Rotation that works',
      alt: 'Four boxes left to right: the issuer issues a new certificate, the secret holds it, the proxy reloads the new certificate, and traffic flows with both sides showing ID.',
      spec: {
        w: 830,
        h: 200,
        nodes: [
          { id: 'iss', x: 20, y: 70, w: 130, h: 60, label: 'Issuer', sub: 'CA or istiod', kind: 'core' },
          { id: 'sec', x: 240, y: 70, w: 130, h: 60, label: 'Secret', sub: 'new cert written', kind: 'store' },
          { id: 'prx', x: 460, y: 70, w: 130, h: 60, label: 'Proxy', sub: 'reloads new cert', kind: 'tool' },
          { id: 'trf', x: 680, y: 70, w: 130, h: 60, label: 'Traffic', sub: 'both sides show ID', kind: 'good' }
        ],
        edges: [
          { from: 'iss', to: 'sec', label: 'issues' },
          { from: 'sec', to: 'prx', label: 'mounted' },
          { from: 'prx', to: 'trf', label: 'serves' }
        ]
      }
    },
    diagram2: {
      title: 'One reader keeps the old copy',
      alt: 'Four boxes left to right: the issuer issues a certificate, the secret holds the new certificate, but the proxy does not read it and still serves the old one, which then expires and causes handshake failures. The middle edge is dashed.',
      spec: {
        w: 830,
        h: 200,
        nodes: [
          { id: 'iss', x: 20, y: 70, w: 130, h: 60, label: 'Issuer', sub: 'CA or istiod', kind: 'core' },
          { id: 'sec', x: 240, y: 70, w: 130, h: 60, label: 'Secret', sub: 'new cert written', kind: 'store' },
          { id: 'prx', x: 460, y: 70, w: 130, h: 60, label: 'Proxy', sub: 'still old cert', kind: 'warn' },
          { id: 'trf', x: 680, y: 70, w: 130, h: 60, label: 'Handshakes fail', sub: '5xx at the edge', kind: 'warn' }
        ],
        edges: [
          { from: 'iss', to: 'sec', label: 'issues' },
          { from: 'sec', to: 'prx', label: 'not read', style: 'dashed' },
          { from: 'prx', to: 'trf', label: 'expired' }
        ]
      }
    },
    flow: [
      { t: 'Issue short-lived badges', d: 'A CA issues certificates with short lifetimes, and in a mesh istiod does this for workloads. A leaked badge stops working sooner, and rotation runs often, so it must be automated.' },
      { t: 'Write the new badge early', d: 'Good automation renews before expiry and keeps the new certificate and key next to the old ones for an overlap window. That window gives every reader time to switch.' },
      { t: 'Readers reload without a restart', d: 'A proxy or app reads its certificate files again, by reload or by watching for changes. Many mesh proxies pick up new certificates by default, and this behaviour is configurable.' },
      { t: 'Both sides check the new badge', d: 'In mTLS the client and the server each present a certificate and check the other one. New connections use the new badge, and open ones keep running until they close.' },
      { t: 'Alert on days left', d: 'Alert while many days remain, for example 14, so a failed renewal still has time to be fixed. An alert at the expiry day is too late for most fixes.' }
    ],
    useCase: {
      title: 'Rotation with one reader that missed it',
      scenario: 'A payments service runs 200 replicas, and each replica runs a sidecar proxy that presents a certificate for mTLS. The new certificate was written to the Secret on 21 November, with a 90 day life. The old certificate expired at 00:00 UTC on 1 December. The gateway now reports 0.5 percent 5xx, about 100 of 20,000 requests per minute. One replica still serves the old certificate, because its proxy read the file only at startup.',
      walkthrough: [
        {
          say: 'Check the Certificate object. cert-manager reports whether the latest certificate is issued. This is a read-only API call.',
          cmd: { c: 'kubectl get certificate -A', d: 'Lists cert-manager Certificate objects in all namespaces. READY shows whether the latest certificate is issued. Needs cert-manager installed and read access.', priv: 'none', effect: 'read-only' },
          expect: 'Illustrative: a row for payments-mtls in namespace payments with READY True.',
          illustrative: true
        },
        {
          say: 'Read the expiry date of the certificate stored in the Secret. Only the public tls.crt field is read; the private key is not printed.',
          cmd: { c: "kubectl get secret payments-mtls -n payments -o jsonpath='{.data.tls\\.crt}' | base64 -d | openssl x509 -noout -enddate", d: 'Reads only the tls.crt field, decodes it, and prints notAfter. payments-mtls and payments are placeholders. On macOS use base64 -D instead of base64 -d.', priv: 'none', effect: 'read-only' },
          expect: 'Illustrative: notAfter=Feb 19 00:00:00 2027 GMT, the new certificate. The old one ended on 1 December.',
          illustrative: true
        },
        {
          say: 'Compare what one replica actually serves. The Secret being right does not prove that every proxy loaded it.',
          cmd: { c: 'istioctl proxy-config secret my-pod -n payments', d: 'Lists the certificates the proxy holds for one pod, with validity dates. my-pod is a placeholder for one replica name. Read-only; needs istioctl access.', priv: 'none', effect: 'read-only' },
          expect: 'Illustrative: the NOT AFTER column shows Dec 1 for the stale replica, and Feb 19 on a healthy one.',
          illustrative: true
        },
        {
          say: 'Do the arithmetic. One stale replica in 200 is 0.5 percent, which matches the 5xx rate if traffic is spread evenly. That fits one stale reader, but confirm it with per-pod metrics before acting.'
        },
        {
          say: 'Fix the reader, not the badge: reload or restart the stale proxy through your normal rollout, then check it with the same istioctl call.'
        }
      ]
    },
    commands: [
      { c: 'kubectl get certificate -A', d: 'Certificate objects and their READY state, across namespaces.', priv: 'none', effect: 'read-only' },
      { c: 'kubectl describe certificate my-cert -n my-namespace', d: 'Events and conditions for one Certificate: renewal time, last error. my-cert is a placeholder.', priv: 'none', effect: 'read-only' },
      { c: "kubectl get secret my-tls -n my-namespace -o jsonpath='{.data.tls\\.crt}' | base64 -d | openssl x509 -noout -enddate", d: 'The notAfter date of the public certificate only. Use base64 -D on macOS.', priv: 'none', effect: 'read-only' },
      { c: 'istioctl proxy-config secret my-pod -n my-namespace', d: 'Certificates one proxy holds, with their validity. my-pod is a placeholder.', priv: 'none', effect: 'read-only' }
    ],
    pitfalls: [
      'Replacing the certificate file and assuming every reader noticed. A reader that loads only at startup keeps the old copy until it reloads or restarts.',
      'Starting rotation on the expiry day. The overlap window is what gives you time to fix a failed renewal.',
      'Printing the whole Secret with -o yaml to check a date. That also prints tls.key, the private key.'
    ],
    recap: [
      'Short-lived certificates limit the damage of a leak, and they need automation.',
      'Write the new certificate before the old one expires, so the two overlap.',
      'Every reader must load the new certificate, so check replicas as well as the Secret.'
    ],
    practice: [],
    sources: [
      { title: 'Istio: security concepts', url: 'https://istio.io/latest/docs/concepts/security/' },
      { title: 'Kubernetes: managing TLS certificates in a cluster', url: 'https://kubernetes.io/docs/tasks/tls/managing-tls-in-a-cluster/' }
    ],
    check: [
      {
        q: 'The Secret holds a new certificate, but a spot check shows one replica still presents the old notAfter date. What is the best next step?',
        options: [
          'Delete the Secret so every replica is forced to fetch a fresh copy.',
          'Check that replica with a read-only istioctl call, then reload or restart it through the normal rollout.',
          'Assume the Secret is wrong and reissue the CA.',
          'Ignore it, because one replica is too small to matter.'
        ],
        answer: 1,
        why: 'The Secret is the source, so the question is whether each reader loaded it. A read-only check shows what the replica serves, and a normal reload fixes the reader. Deleting the Secret or reissuing the CA changes far more than needed, and ignoring one stale replica leaves a failure waiting.'
      },
      {
        q: 'A Certificate shows READY True with a notAfter 90 days away, yet some mTLS calls still fail after the old certificate expired. What does READY prove?',
        options: [
          'That every replica is already serving the new certificate.',
          'That the old certificate is no longer held in any memory.',
          'That the issuer produced a valid new certificate, which does not show what each proxy has loaded.',
          'That the network path between replicas is clean.'
        ],
        answer: 2,
        why: 'READY reports the Certificate object: the issuer made a new certificate and stored it. It does not show what each running proxy loaded, so a stale reader can hide behind a green status. The other options claim per-replica, memory or network facts that READY does not measure.'
      },
      {
        q: 'You need the days left on a certificate stored in a Secret, without seeing the private key. Which command fits?',
        options: [
          'kubectl get secret my-tls -n my-namespace -o yaml',
          'kubectl delete secret my-tls -n my-namespace, then wait for a new one.',
          'cat tls.key to read the expiry date.',
          'Read only the tls.crt field, decode it, and pass it to openssl x509 -noout -enddate.'
        ],
        answer: 3,
        why: 'Reading only tls.crt gives the public certificate and its notAfter date, with no private key shown. Printing the whole Secret with -o yaml also shows tls.key. Deleting the Secret is destructive, and cat on a key file exposes the private key and is not a date check.'
      }
    ],
    tags: ['mtls', 'rotation', 'netx']
  },
  {
    id: 'NX08',
    module: 'netx',
    track: 'netx',
    order: 8,
    title: 'DNS end to end: from a name to an address',
    level: 'core',
    minutes: 8,
    hook: '16:41 pager: the payments name points to the new server, yet support reports users still reaching the old one 40 minutes after the change. Caching is the first suspect.',
    analogy: {
      uses: ['dns', 'ip', 'latency'],
      story: 'A caller who needs a building looks the name up in the City phone book. The caller checks a notebook first, then asks the Region directory, which passes the question up the chain until the owner answers with a Street address. Each clerk keeps the answer on file for a while, so the next caller is served faster. Every extra hop adds Travel time.',
      limits: 'Real DNS answers arrive as small packets, not from a clerk reading a book, and real caches have sizes and eviction rules. The picture is a rough map of who asks whom, not a protocol diagram.'
    },
    bigIdea: 'A name passes through several caches before it becomes an address, and each cache keeps its copy for the TTL the record owner set. A change reaches users only as fast as the oldest cached copy expires.',
    diagram: {
      title: 'From a name to an address',
      alt: 'Four boxes left to right: a client asks for a name, the recursive resolver asks the root and TLD servers, which point to the authoritative server, which holds the answer. The answer returns along the same path.',
      spec: {
        w: 830,
        h: 200,
        nodes: [
          { id: 'cli', x: 20, y: 70, w: 130, h: 60, label: 'Client', sub: 'stub resolver', kind: 'actor' },
          { id: 'res', x: 240, y: 70, w: 130, h: 60, label: 'Resolver', sub: 'recursive, cached', kind: 'core' },
          { id: 'root', x: 460, y: 70, w: 130, h: 60, label: 'Root and TLD', sub: 'point to owner', kind: 'net' },
          { id: 'auth', x: 680, y: 70, w: 130, h: 60, label: 'Authoritative', sub: 'owner answers', kind: 'store' }
        ],
        edges: [
          { from: 'cli', to: 'res', label: 'query' },
          { from: 'res', to: 'root', label: 'ask' },
          { from: 'root', to: 'auth', label: 'refer' }
        ]
      }
    },
    diagram2: {
      title: 'The cache keeps the old IP',
      alt: 'Three boxes and one more: the user query reaches a resolver that still holds the old IP, so traffic goes to the old server. The resolver does not ask the authoritative server, shown by a dashed edge, so the new IP is missed.',
      spec: {
        w: 620,
        h: 240,
        nodes: [
          { id: 'usr', x: 20, y: 40, w: 130, h: 60, label: 'User', sub: 'types the name', kind: 'actor' },
          { id: 'res', x: 240, y: 40, w: 130, h: 60, label: 'Resolver', sub: 'old IP cached', kind: 'warn' },
          { id: 'old', x: 460, y: 40, w: 130, h: 60, label: 'Old server', sub: 'still gets traffic', kind: 'warn' },
          { id: 'auth', x: 240, y: 160, w: 130, h: 60, label: 'Authoritative', sub: 'new IP now', kind: 'store' }
        ],
        edges: [
          { from: 'usr', to: 'res', label: 'query' },
          { from: 'res', to: 'old', label: 'old IP' },
          { from: 'res', to: 'auth', label: 'not asked', style: 'dashed' }
        ]
      }
    },
    flow: [
      { t: 'The stub resolver asks', d: 'The client (its stub resolver, a small helper on the machine) asks for a name. It checks its own short-term copy first.' },
      { t: 'The recursive resolver walks the tree', d: 'If nothing is cached, the recursive resolver asks a root server, which points to the top-level domain (for example .com), which points to the owner of the name.' },
      { t: 'The owner answers', d: 'The authoritative server holds the record, such as an A record with an IPv4 address and a TTL in seconds. The reply travels back along the same path.' },
      { t: 'Every cache keeps a copy for its TTL', d: 'Each cache keeps an answer until the TTL runs out. Failed lookups can be cached too (negative caching), for a time taken from the zone SOA record.' },
      { t: 'Search lists add queries', d: 'Kubernetes pods default to ndots:5. A name with fewer than five dots is tried with each search suffix before the plain name, so one lookup can cost several queries.' }
    ],
    useCase: {
      title: 'The record changed, but some users still reach the old server',
      scenario: 'At 16:00 you move the payments name from 198.51.100.7 to 198.51.100.20. The record had a TTL of 3600 seconds, so a resolver that fetched it just before the change may hold the old answer for up to one hour. At 16:40 support says some users still reach the old server. Use read-only queries to see which copy each path holds.',
      walkthrough: [
        {
          say: 'Ask your usual resolver. In the answer, the number after the name is the TTL: seconds the cache still has left, which counts down.',
          cmd: { c: 'dig payments.example.com +noall +answer', d: 'Prints only the answer section from your default resolver. payments.example.com is a placeholder name. The dig tool comes from the bind-utils or dnsutils package.', priv: 'none', effect: 'read-only' },
          expect: 'Illustrative: payments.example.com. 2481 IN A 198.51.100.7. The TTL 2481 is seconds left, so this cache fetched the record about 1119 seconds ago.',
          illustrative: true
        },
        {
          say: 'Ask an authoritative server directly. It holds the owner copy, so its answer should show the new IP and a full TTL.',
          cmd: { c: 'dig @ns1.example.com payments.example.com +noall +answer', d: 'Sends the query to one named authoritative server, bypassing the caches. ns1.example.com is a placeholder for the zone name server; find the real one with dig NS.', priv: 'none', effect: 'read-only' },
          expect: 'Illustrative: payments.example.com. 3600 IN A 198.51.100.20.',
          illustrative: true
        },
        {
          say: 'Ask a public cache for comparison. If its answer differs from the authoritative one, that cache is holding an older copy.',
          cmd: { c: 'dig @8.8.8.8 payments.example.com +noall +answer', d: 'Sends the query to a public recursive resolver. It is also a cache, so its answer depends on when it last refreshed.', priv: 'none', effect: 'read-only' },
          expect: 'Illustrative: a TTL below 3600 with 198.51.100.7, which means this cache has not refreshed yet.',
          illustrative: true
        },
        {
          say: 'Do the arithmetic. A cache that refreshed just before the change keeps the old answer for at most 3600 seconds, so the worst case is one hour after the change. Watch the TTL fall toward zero and retest after it does.'
        },
        {
          say: 'Plan the next change better: lower the TTL at least one old TTL (one hour) before the change, then raise it again after the change settles.'
        }
      ]
    },
    commands: [
      { c: 'dig example.com', d: 'Full answer from your default resolver: the ANSWER SECTION with TTL, and the SERVER line that says which resolver answered.', priv: 'none', effect: 'read-only' },
      { c: 'dig +short example.com', d: 'Just the answer values, one per line. Useful in scripts, but the TTL is hidden.', priv: 'none', effect: 'read-only' },
      { c: 'timeout 20 dig +trace example.com', d: 'Walks from the root down to the owner, printing each step. timeout 20 bounds the run.', priv: 'none', effect: 'read-only' },
      { c: 'cat /etc/resolv.conf', d: 'Shows the name servers, the search list and the ndots value that your client uses.', priv: 'none', effect: 'read-only' },
      { c: 'getent hosts example.com', d: 'Resolves a name through the system name service switch, the same path most programs use.', priv: 'none', effect: 'read-only' }
    ],
    pitfalls: [
      'Trusting one answer. Another resolver may hold an older copy, so ask the authoritative server too before you conclude anything.',
      'Reading the TTL as the full value. In an answer from a cache, the TTL is the time that cache still has left.',
      'Expecting a lower TTL to fix things at once. Caches that fetched the record earlier keep the old TTL until it runs out, so lower it ahead of time.'
    ],
    recap: [
      'A name passes through a stub resolver, a recursive resolver and the owner authoritative server.',
      'Each cache keeps an answer for its TTL, and failed lookups can be cached too.',
      'In Kubernetes, ndots:5 makes short names try the search list first, which adds queries.'
    ],
    practice: [],
    sources: [
      { title: 'RFC 1034: Domain Names, Concepts and Facilities', url: 'https://www.rfc-editor.org/rfc/rfc1034' },
      { title: 'RFC 2308: Negative Caching of DNS Queries', url: 'https://www.rfc-editor.org/rfc/rfc2308' },
      { title: 'Kubernetes: DNS for Services and Pods', url: 'https://kubernetes.io/docs/concepts/services-networking/dns-pod-service/' }
    ],
    check: [
      {
        q: 'A record changed an hour ago. Your dig shows the old IP with TTL 2481 counting down, and an authoritative server shows the new IP with TTL 3600. What is the most defensible conclusion?',
        options: [
          'Your resolver holds an older cached copy that expires in about 2481 seconds, so users behind it may still see the old IP.',
          'The authoritative server is wrong, so restart it right away.',
          'The change was rolled back, so the old IP is the correct answer.',
          'Clear your browser cache, because DNS answers are stored in the browser.'
        ],
        answer: 0,
        why: 'The authoritative server holds the new value, so the difference lives in a cache. A counting-down TTL is the time that cache still has before it refreshes. Restarting the authoritative server or clearing the browser cache does not change a resolver copy, and the rollback option conflicts with the authoritative answer.'
      },
      {
        q: 'Before a planned IP change, the record has TTL 3600. What is the safest preparation?',
        options: [
          'Delete the record and recreate it after the change.',
          'Lower the TTL to 300 at least one old TTL (1 hour) before the change, then raise it again once the change settles.',
          'Raise the TTL to 86400 so caches keep the answer longer.',
          'Tell users to type the new IP address into their browsers.'
        ],
        answer: 1,
        why: 'Caches that fetched the record before the change keep the old TTL until it runs out, so lowering it early makes them refresh soon. Deleting the record causes an outage. A longer TTL makes stale answers last longer, and typing IP addresses by hand does not fix the record for everyone.'
      },
      {
        q: 'A call to api.payments in a pod takes several DNS queries before it succeeds. resolv.conf shows ndots:5. What explains the extra queries?',
        options: [
          'The DNS server has a TTL bug and should be replaced.',
          'The pod uses IPv6 only, so every name is queried twice.',
          'api.payments has fewer than five dots, so the resolver tries each search suffix before the plain name.',
          'The name is longer than 253 characters, so the resolver splits it.'
        ],
        answer: 2,
        why: 'With ndots:5, a name with fewer than five dots is tried against each search domain first, and only then as a plain name. Each try is a separate query, which is why one call can cost several. A TTL bug, an IPv6 setting or the name length would not produce this search pattern.'
      }
    ],
    tags: ['dns', 'ttl', 'netx']
  }
]);
