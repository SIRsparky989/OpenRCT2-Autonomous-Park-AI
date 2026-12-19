# OpenRCT2 Update Gateway

Read-only, credential-free lookup of the latest public stable GitHub release
for the supported plugins. Upstream requests use HTTPS; the game can read the
small version-only response over plain HTTP. Never use the response for
automatic code downloads or installation. A failed request must not be
treated as a successful update check.

| Endpoint | Repository |
| --- | --- |
| /parkai.php | SIRsparky989/OpenRCT2-Autonomous-Park-AI |
| /touch.php | SIRsparky989/OpenRCT2-Touch-Mod |
| /benchwarmer.php | SIRsparky989/OpenRCT2-Benchwarmer-Extended- |
| /health | Local health check |

Deployment: use the Dockerfile (service root directory /UpdateGateway).
Set PORT to 8080 and expose TCP proxy to internal port 8080. Enable Serverless
to avoid idle resource usage. Do not select any paid plan or add payment
information. The public TCP proxy domain and port must be verified before
configuring the plugin. On initial wake-up an update check can fail; retry
later. The gateway makes no periodic outbound requests. No secrets required.

Local validation: `python -m unittest -v test_gateway.py`.
