<img src="https://user-images.githubusercontent.com/4752441/209329469-aee5d699-af5e-467b-9213-4d09b1a22012.png" width="50%" height="50%">

# Lido Validator Ejector

Daemon service which loads LidoOracle events for validator exits and sends out exit messages when necessary.

On start, it will load events from a configurable amount of blocks behind and then poll for new events.

## Requirements

- Node.js 24.22.3 and Yarn 1.22.22 for local installation and development

- Folder of pre-signed exit messages as individual JSON files in either [spec format](https://github.com/lidofinance/validator-ejector/blob/d2e4db190935239e019618b948a1bd1cea20f88f/src/services/messages-processor/service.ts#L19-L25) (generic) or [ethdo output format](https://github.com/wealdtech/ethdo/blob/master/docs/usage.md#exit)
- Execution node
- Consensus node

This service has to be run in a single instance as it expects to fulfil every request to exit. Each unfulfilled request (no exit message being present for required validator) will log an error.

## Configuration

### Operation Modes

For both modes, Ejector will monitor exit request events, but react to them differently.

#### Messages Mode

In this mode, Ejector will load pre-signed exit messages from .json files on start, validate them, and submit them to a CL node when necessary.

Mode is activated by setting the MESSAGES_LOCATION variable.

#### Webhook Mode

In this mode, Ejector will make a request to a specified endpoint when an exit needs to be made instead of submitting a pre-signed exit message to a CL node.

Mode is activated by setting the VALIDATOR_EXIT_WEBHOOK variable.

Requests can optionally be authenticated with a bearer token by setting either the WEBHOOK_TOKEN variable or the WEBHOOK_TOKEN_FILE variable pointing to a file with the token inside. The token is sent in the `Authorization: Bearer <token>` header. Set WEBHOOK_HEADER to send the token in a custom header instead (e.g. `X-Api-Key: <token>`), in which case the raw token is sent without the `Bearer` prefix.

This allows NOs to implement JIT approach by offloading exiting logic to an external service and using the Ejector as a secure exit events reader.

On the endpoint, JSON will be POSTed with the following structure:

```json
{
  "validatorIndex": "123",
  "validatorPubkey": "0x123"
}
```

200 response from the endpoint will be counted as a successful exit, non-200 as a fail.

### Environment Variables

Options are configured via environment variables.

| Variable                                      | Required | Default/Example       | Description                                                                                                                                                                                                                                                                     |
|-----------------------------------------------|----------|-----------------------|---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| EXECUTION_NODE                                | Yes      | http://1.2.3.4:8545   | Ethereum Execution Node endpoint. Accepts a single URL or a comma-separated list (e.g. `http://primary:8545,http://backup:8545`). Each request tries the endpoints in order; on a 5xx, 408, 429, network or timeout error the daemon moves to the next URL. Other 4xx and validation errors are terminal (not retried across endpoints). Voluntary-exit submissions are an exception: they broadcast to every CL URL in parallel. **Cross-endpoint consistency.** At startup the daemon issues `eth_chainId` to every EL URL and `/eth/v1/config/deposit_contract` to every CL URL, and refuses to boot if the chain ids disagree. Misconfigured mixed-network URLs (e.g. mainnet + testnet pasted together) are caught at boot, not in production.        |
| EXECUTION_NODE_FILE                           | No       | execution_node.txt    | Path to a file with the `EXECUTION_NODE` value inside. Ignored if EXECUTION_NODE is set |
| CONSENSUS_NODE                                | Yes      | http://1.2.3.4:5051   | Ethereum Consensus Node endpoint. Same multi-URL semantics as `EXECUTION_NODE`.                                                                                                                                                                                                                                                          |
| CONSENSUS_NODE_FILE                           | No       | consensus_node.txt    | Path to a file with the `CONSENSUS_NODE` value inside. Ignored if CONSENSUS_NODE is set |
| JWT_SECRET_PATH                               | No       | /data/neth/jwt.hex    | Path to JWT secret hex file for Nethermind RPC authentication. If provided, will generate a new JWT token for each execution node request. The same secret is sent to every URL configured in `EXECUTION_NODE`.                                                                                                                          |
| LOCATOR_ADDRESS                               | Yes      | 0x123                 | Address of the Locator contract [Hoodi](https://docs.lido.fi/deployed-contracts/hoodi/) / [Mainnet](https://docs.lido.fi/deployed-contracts/)                                                                                                                                   |
| EJECTOR_SCOPE                                 | Yes*     | {"1":[123]}           | Preferred module-to-operators mapping: object keys are `stakingModuleId`, array values are `operatorIds`. Example: `{"1":[123]}` means staking module `1`, operator `123`; `{"1":[123],"4":[0,1]}` adds staking module `4` operators `0` and `1`. Replaces deprecated `STAKING_MODULE_ID`, `OPERATOR_ID`, and `OPERATOR_IDENTIFIERS`. |
| STAKING_MODULE_ID                             | No       | 123                   | Deprecated legacy single-module config. Use `EJECTOR_SCOPE` instead.                                                                                                                                                                                                            |
| OPERATOR_ID                                   | No       | 123                   | Deprecated legacy single-operator config. Use `EJECTOR_SCOPE` instead.                                                                                                                                                                                                          |
| OPERATOR_IDENTIFIERS                          | No       | [0,1,2]               | Deprecated legacy multi-operator config for one `STAKING_MODULE_ID`. Use `EJECTOR_SCOPE` instead.                                                                                                                                                                               |
| MESSAGES_LOCATION                             | No       | messages              | Local folder or external storage bucket url to load json exit message files from. Required if you are using exit messages mode                                                                                                                                                  |
| VALIDATOR_EXIT_WEBHOOK                        | No       | http://webhook        | POST validator info to an endpoint instead of sending out an exit message in order to initiate an exit. Required if you are using webhook mode                                                                                                                                  |
| VALIDATOR_EXIT_WEBHOOK_FILE                   | No       | webhook_inside.txt    | Path to a file with the `VALIDATOR_EXIT_WEBHOOK` value inside. Ignored if VALIDATOR_EXIT_WEBHOOK is set |
| ORACLE_ADDRESSES_ALLOWLIST                    | Yes      | ["0x123"]             | Addresses allowed to sign Oracle consensus report transactions. Take the members of the HashConsensus contract on [Hoodi](https://hoodi.etherscan.io/address/0x32EC59a78abaca3f91527aeB2008925D5AaC1eFC)/[Mainnet](https://etherscan.io/address/0xD624B08C83bAECF0807Dd2c6880C3154a5F0B288). If a member is an EDF (LIP-37) `DelegationContract`, list its delegate (`getDelegate()`) instead of the contract address, since the delegate signs the report transaction. When a delegate is rotated, keep the old delegate in the list until its reports are older than the `BLOCKS_PRELOAD` window |
| SUBMIT_TX_HASH_ALLOWLIST                      | No       | ["0x123"]             | Exact hashes of final non-Oracle transactions that call `submitExitRequestsData`. The Ejector reconstructs the signed transaction hash and accepts only validator pubkeys present in its authenticated calldata. Leave empty to reject this path. |
| MESSAGES_PASSWORD                             | No       | password              | Password to decrypt encrypted exit messages with. Needed only if you encrypt your exit messages                                                                                                                                                                                 |
| MESSAGES_PASSWORD_FILE                        | No       | password_inside.txt   | Path to a file with password inside to decrypt exit messages with. Needed only if you have encrypted exit messages. The whole file content is the password: a final line feed is part of it. Write the file without a final line feed, unless the messages were encrypted with one. The encryptor reads `MESSAGES_PASSWORD_FILE` the same way |
| BLOCKS_PRELOAD                                | No       | 50000                 | Amount of blocks to load events from on start. Increase if daemon was not running for some time. Defaults to a week of blocks                                                                                                                                                   |
| LOAD_LOGS_STEP                                | No       | 10000                 | Maximum block range per eth_getLogs request. Wider ranges are split into multiple requests. Lower this value if your node or RPC provider limits event query ranges                                                                                                             |
| VALIDATORS_BATCH_SIZE                         | No       | 1000                  | Validator IDs per Consensus API validators request batch.                                                                                                                                                                                                                       |
| JOB_INTERVAL                                  | No       | 384000                | Time interval in milliseconds to run checks. Defaults to time of 1 epoch                                                                                                                                                                                                        |
| HTTP_PORT                                     | No       | 8989                  | Port to serve metrics and health check on                                                                                                                                                                                                                                       |
| RUN_METRICS                                   | No       | false                 | Enable metrics endpoint                                                                                                                                                                                                                                                         |
| RUN_HEALTH_CHECK                              | No       | true                  | Enable the `/health` and `/ready` endpoints                                                                                                                                                                                                                                                  |
| LOGGER_LEVEL                                  | No       | info                  | Severity level from which to start showing errors eg info will hide debug messages. One of: debug, info, log, warn, error                                                                                                                                                       |
| LOGGER_FORMAT                                 | No       | json                  | JSON or simple log output: json/simple. Every record goes to stdout                                                                                                                                                                                                             |
| LOGGER_SECRETS                                | No       | []                    | JSON array of extra env var names or literal values to redact from logs. The values of `EXECUTION_NODE`, `CONSENSUS_NODE`, `VALIDATOR_EXIT_WEBHOOK`, `MESSAGES_PASSWORD` and `WEBHOOK_TOKEN`, also from their `*_FILE` variables, are always redacted. `EXECUTION_NODE` and `CONSENSUS_NODE` also redact each URL from a comma-separated RPC list. |
| DRY_RUN                                       | No       | false                 | Run the service without actually sending out exit messages                                                                                                                                                                                                                      |
| TRUST_MODE                                    | No       | false                 | Skip security checks for exit requests. Please, use it only if you running your own RPC nodes.                                                                                                                                                                                  |
| DISABLE_SECURITY_DONT_USE_IN_PRODUCTION       | No       | false                 | Deprecated: Use TRUST_MODE instead. Skip security checks for exit requests                                                                                                                                                                                                      |
| FORCE_DENCUN_FORK_MODE                        | No       | false                 | Start the service in Dencun fork mode                                                                                                                                                                                                                                           |
| WEBHOOK_ABORT_TIMEOUT_MS                      | No       | 10_000                | Timeout for webhook response                                                                                                                                                                                                                                                    |
| WEBHOOK_MAX_RETRIES                           | No       | 0                     | Maximum retries for webhook                                                                                                                                                                                                                                                     |
| WEBHOOK_TOKEN                                 | No       | token                 | Bearer token sent in the Authorization header of webhook requests |
| WEBHOOK_TOKEN_FILE                            | No       | token_inside.txt      | Path to a file with the webhook bearer token inside. Ignored if WEBHOOK_TOKEN is set |
| WEBHOOK_HEADER                                | No       | Authorization         | Header the webhook token is sent in. With the default Authorization header the token is sent as `Bearer <token>`, with a custom header (e.g. X-Api-Key) the raw token is sent                                                                                                   |
| CAPELLA_FORK_VERSION                          | No       | 0x03000000            | Optional parameter to specify Capella fork version                                                                                                                                                                                                                              |

Messages can also be loaded from remote storages: AWS S3 and Google Cloud Storage.

Simply set a url with an appropriate protocol in `MESSAGES_LOCATION`:

- `s3://` for S3
- `gs://` for GCS

Authentication setup: [GCS](https://cloud.google.com/docs/authentication/application-default-credentials#attached-sa), [S3](https://docs.aws.amazon.com/sdk-for-javascript/v3/developer-guide/setting-credentials-node.html).

## Preparing Exit Messages

Once you generate and sign exit messages, you can encrypt them for storage safety.

Exit messages are encrypted and decrypted following the [EIP-2335](https://github.com/ethereum/EIPs/blob/master/EIPS/eip-2335.md) spec.

You can check a simple example in JS in `encryptor` folder:

Simply copy JSON exit message files to `encryptor/input`, set encryption password as `MESSAGES_PASSWORD` in `.env` and run:

```bash
yarn encrypt
```

Done, your encrypted files will be in `encryptor/output`.

## Running

Either:

- Use a Docker image from [Docker Hub](https://hub.docker.com/r/lidofinance/validator-ejector)
- Clone repo, install dependencies, build and start the service:

```bash
git clone https://github.com/lidofinance/validator-ejector.git
cd validator-ejector
nvm install
nvm use
npm install --global yarn@1.22.22
yarn install --frozen-lockfile --non-interactive
yarn build
yarn start
```

Don't forget env variables in the last command.

### Development and checks

Use the same Node and Yarn versions for application and fork tests:

```bash
nvm use
yarn install --frozen-lockfile --non-interactive
yarn build
yarn typecheck
yarn lint
yarn test
```

`yarn dev` runs the TypeScript entry point with tsx. `yarn encrypt` also uses
tsx and requires the development dependencies. After building, the encryption
script can be run with `node dist/encryptor/encrypt.js` using production
dependencies. Run it from the repository root with the input/output folders
and password configured as described above.

The production build excludes tests and their fixtures. `yarn typecheck`
checks application, encryption, test, and Vitest configuration sources.
`yarn lint:fix` applies lint and formatting fixes explicitly. See
[dependency notes](docs/dependencies.md) for the version constraints and
security-audit limits.

### Running e2e tests

Hardhat is a pinned development dependency installed from `yarn.lock`.
All three e2e suites run on Node.js 24.22.3:

```bash
EXECUTION_NODE="$MAINNET_ARCHIVE_RPC" yarn test:e2e
```

Set `MAINNET_ARCHIVE_RPC` to a mainnet execution RPC with historical state at
block **25782077**. The EDF suite starts a local Hardhat fork on port 8560
and sends its test transactions only to that local fork. It needs contract
state at the pinned block, so an endpoint that only serves historical blocks
or logs is insufficient. The other suites read execution and consensus data.
See their configurations for the default consensus endpoint.

In GitHub Actions, set `EDF_E2E_EXECUTION_NODE` to the archive-capable mainnet
RPC. A public fallback in the test configuration may require a provider token
or lack historical state; it is not a substitute for a working archive RPC.

## Metrics

Enable metrics endpoint by setting `HTTP_PORT=1234` and `RUN_METRICS=true` environment variables.

Metrics will be available on `$HOST:$HTTP_PORT/metrics`.

Available metrics:

- exit_messages: ['valid'] - Exit messages and their validity: JSON parseability, structure and signature
- exit_actions: ['result'] - Statuses of initiated validator exits
- event_security_verification: ['result'] - Statuses of exit event security verifications
- polling_last_blocks_duration_seconds: ['eventsNumber'] - Duration of polling last blocks in microseconds
- execution_request_duration_seconds: ['result', 'status', 'domain'] - Execution node request duration in microseconds
- consensus_request_duration_seconds: ['result', 'status', 'domain'] - Consensus node request duration in microseconds
- webhook_request_duration_seconds: ['result', 'status', 'domain'] - Exit webhook request duration in seconds
- messages_read_duration_seconds: ['result', 'source'] - Duration of one full read of the exit messages source: local, s3, gs
- storage_request_duration_seconds: ['result', 'source', 'operation'] - Duration of every request to S3 or Google Storage: a listing page (list) or one object download (get)
- job_duration_seconds: ['name', 'interval', 'result'] - Duration of Ejector cycle cron job
- job_message_reloader_duration_seconds: ['name', 'interval', 'result'] - Duration of Pre-signed message reloader cron job
- exit_messages_left_number - Number of exit messages left
- exit_messages_left_percent - Percentage of exit messages left

## Health and readiness

With `HTTP_PORT` set and `RUN_HEALTH_CHECK=true`, the daemon serves two endpoints:

- `/health` answers `200` as soon as the HTTP server is up. Use it for the liveness probe. The server starts after the chain-id and sync checks of the nodes, which retry with a 30 second timeout per attempt, so give the liveness probe a `startupProbe` or an initial delay that covers that window.
- `/ready` answers `503` until the initial events and exit messages are loaded, then `200` for the rest of the process life. Use it for the readiness probe. It does not follow the health of the nodes or the messages storage.

A failed initial load, including an inaccessible messages directory, stops the process with exit code 1. In the polling loop a failed cycle is logged as a warning, counted in `job_duration_seconds` with `result="error"`, and retried on the next interval.

## Safety Features

- Encrypted messages allow for secure file storage
- Invalid files in messages folder are noticed
- Exit JSON structure is checked
- Exit signature is fully validated
- Exit event pubkeys are checked to exist in transaction data
- Exit event report data hashes are checked to match hashes in original submitReport() Oracle transactions
- Exit events original consensus transactions are checked to be signed by allowlisted addresses (Oracle members, or the delegates of EDF Oracle members)
- Node requests are repeated on error or timeouts
- Amount of messages left to send out can be checked using metrics
- Dry run mode to test setup

## Troubleshooting

BLST 2.2.0 uses native prebuilt packages for supported platforms, including
macOS ARM64 and Linux ARM64/AMD64. Do not reuse `node_modules` from another
platform or suppress optional dependencies during installation. A native
BLST import failure must be fixed before starting the daemon; there is no
JavaScript fallback.

Use Node.js 24.22.3 and a fresh frozen installation when diagnosing native
loading errors. Production Docker builds install dependencies inside the
target architecture; they do not copy host `node_modules`.

The image builds on Docker Hardened Images (`dhi.io/node`, Debian 13): run
`docker login dhi.io` once before `docker build`. Pulling the published image
needs no login. The image has no shell and no package manager.
