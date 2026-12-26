import { configBase, mockConfig } from '../../test/config.js'
import {
  makeConfig,
  makeLoggerConfig,
  makeValidationConfig,
  makeWebhookProcessorConfig,
  resolveAutomaticLoggerSecrets,
} from './service.js'
import { mockLogger } from '../../test/logger.js'
import { makeLogger } from '../../lib/index.js'
import { writeFileSync, rmSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'

let logger = mockLogger()

describe('config module', () => {
  beforeEach(() => {
    logger = mockLogger()
  })

  test('invalid config', () => {
    const env = {} as NodeJS.ProcessEnv

    const makeConf = () => makeConfig({ logger, env })

    expect(makeConf).toThrow()
  })

  test('config with messages', () => {
    const config = { ...configBase, MESSAGES_LOCATION: 'messages' }

    const makeConf = () =>
      makeConfig({ logger, env: config as unknown as NodeJS.ProcessEnv })

    expect(makeConf).not.toThrow()
  })

  test('config with webhook', () => {
    const config = { ...configBase, VALIDATOR_EXIT_WEBHOOK: 'http://webhook' }

    const makeConf = () =>
      makeConfig({ logger, env: config as unknown as NodeJS.ProcessEnv })

    expect(makeConf).not.toThrow()
  })

  describe('BLOCKS_PRELOAD', () => {
    test.each(['', '   '])('defaults the blank value %#', (value) => {
      const config = mockConfig(logger, { BLOCKS_PRELOAD: value })

      expect(config.BLOCKS_PRELOAD).toBe(50000)
    })
  })

  test.each(['', '   '])('defaults blank optional settings %#', (value) => {
    const config = mockConfig(logger, {
      JOB_INTERVAL: value,
      HTTP_PORT: value,
      CAPELLA_FORK_VERSION: value,
    })

    expect(config.JOB_INTERVAL).toBe(384000)
    expect(config.HTTP_PORT).toBe(8989)
    expect(config.CAPELLA_FORK_VERSION).toBeUndefined()
  })

  test('keeps a zero HTTP_PORT', () => {
    expect(mockConfig(logger, { HTTP_PORT: '0' }).HTTP_PORT).toBe(0)
  })

  test('invalid optional bool config includes env var name', () => {
    const config = {
      ...configBase,
      TRUST_MODE: '',
    }

    const makeConf = () =>
      makeConfig({ logger, env: config as unknown as NodeJS.ProcessEnv })

    expect(makeConf).toThrow('Invalid TRUST_MODE value: expected true or false')
  })

  test('defaults validators batch size', () => {
    const config = { ...configBase, MESSAGES_LOCATION: 'messages' }

    const result = makeConfig({
      logger,
      env: config as unknown as NodeJS.ProcessEnv,
    })

    expect(result.VALIDATORS_BATCH_SIZE).toBe(1000)
  })

  test('accepts validators batch size override', () => {
    const config = {
      ...configBase,
      MESSAGES_LOCATION: 'messages',
      VALIDATORS_BATCH_SIZE: '32',
    }

    const result = makeConfig({
      logger,
      env: config as unknown as NodeJS.ProcessEnv,
    })

    expect(result.VALIDATORS_BATCH_SIZE).toBe(32)
  })

  test('normalizes validators batch size to positive integer', () => {
    const cases = [
      ['0', 1000],
      ['-1', 1],
      ['1.5', 1],
    ] as const

    for (const [value, expected] of cases) {
      const result = makeConfig({
        logger,
        env: {
          ...configBase,
          MESSAGES_LOCATION: 'messages',
          VALIDATORS_BATCH_SIZE: value,
        } as unknown as NodeJS.ProcessEnv,
      })

      expect(result.VALIDATORS_BATCH_SIZE).toBe(expected)
    }
  })

  test('defaults load logs step', () => {
    const config = { ...configBase, MESSAGES_LOCATION: 'messages' }

    const result = makeConfig({
      logger,
      env: config as unknown as NodeJS.ProcessEnv,
    })

    expect(result.LOAD_LOGS_STEP).toBe(10000)
  })

  test('accepts load logs step override', () => {
    const config = {
      ...configBase,
      MESSAGES_LOCATION: 'messages',
      LOAD_LOGS_STEP: '500',
    }

    const result = makeConfig({
      logger,
      env: config as unknown as NodeJS.ProcessEnv,
    })

    expect(result.LOAD_LOGS_STEP).toBe(500)
  })

  test('normalizes load logs step to positive integer', () => {
    const cases = [
      ['0', 10000],
      ['-1', 1],
      ['1.5', 1],
    ] as const

    for (const [value, expected] of cases) {
      const result = makeConfig({
        logger,
        env: {
          ...configBase,
          MESSAGES_LOCATION: 'messages',
          LOAD_LOGS_STEP: value,
        } as unknown as NodeJS.ProcessEnv,
      })

      expect(result.LOAD_LOGS_STEP).toBe(expected)
    }
  })

  test('rejects non-numeric load logs step', () => {
    const makeConf = () =>
      makeConfig({
        logger,
        env: {
          ...configBase,
          MESSAGES_LOCATION: 'messages',
          LOAD_LOGS_STEP: 'not-a-number',
        } as unknown as NodeJS.ProcessEnv,
      })

    expect(makeConf).toThrow('Invalid number input')
  })

  test('validation config includes validators batch size', () => {
    const config = {
      ...configBase,
      MESSAGES_LOCATION: 'messages',
      VALIDATORS_BATCH_SIZE: '8',
    }

    const result = makeValidationConfig({
      env: config as unknown as NodeJS.ProcessEnv,
    })

    expect(result.VALIDATORS_BATCH_SIZE).toBe(8)
  })

  describe('operator identification validation', () => {
    test('should throw when neither OPERATOR_ID nor OPERATOR_IDENTIFIERS are provided', () => {
      // Remove operator IDs from the base config
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      const { OPERATOR_ID, ...configWithoutOperatorId } = configBase

      const makeConf = () =>
        makeConfig({
          logger,
          env: configWithoutOperatorId as unknown as NodeJS.ProcessEnv,
        })

      expect(makeConf).toThrow(
        'Neither MESSAGES_LOCATION nor VALIDATOR_EXIT_WEBHOOK are defined. Please set one of them.'
      )
    })

    test('should not throw when only OPERATOR_ID is provided', () => {
      const config = {
        ...configBase,
        VALIDATOR_EXIT_WEBHOOK: 'http://webhook',
        OPERATOR_ID: '123',
        OPERATOR_IDENTIFIERS: undefined,
      }

      const makeConf = () =>
        makeConfig({ logger, env: config as unknown as NodeJS.ProcessEnv })

      expect(makeConf).not.toThrow()

      const configResult = makeConf()
      expect(configResult.OPERATOR_IDS).toEqual([123])
    })

    test('should not throw when only OPERATOR_IDENTIFIERS with values is provided', () => {
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      const { OPERATOR_ID, ...configWithoutOperatorId } = configBase
      const config = {
        ...configWithoutOperatorId,
        VALIDATOR_EXIT_WEBHOOK: 'http://webhook',
        OPERATOR_IDENTIFIERS: '[1, 2, 3]',
      }

      const makeConf = () =>
        makeConfig({ logger, env: config as unknown as NodeJS.ProcessEnv })

      expect(makeConf).not.toThrow()

      const configResult = makeConf()
      expect(configResult.OPERATOR_IDS).toEqual([1, 2, 3])
    })

    test('if both values are set, OPERATOR_IDENTIFIERS must be selected', () => {
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      const { OPERATOR_ID, ...configWithoutOperatorId } = configBase
      const config = {
        ...configWithoutOperatorId,
        VALIDATOR_EXIT_WEBHOOK: 'http://webhook',
        OPERATOR_IDENTIFIERS: '[1, 2, 3]',
        OPERATOR_ID: '2222',
      }

      const makeConf = () =>
        makeConfig({ logger, env: config as unknown as NodeJS.ProcessEnv })

      expect(makeConf).not.toThrow()

      const configResult = makeConf()
      expect(configResult.OPERATOR_IDS).toEqual([1, 2, 3])
    })

    test('should throw when OPERATOR_IDENTIFIERS is empty array', () => {
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      const { OPERATOR_ID, ...configWithoutOperatorId } = configBase
      const config = {
        ...configWithoutOperatorId,
        OPERATOR_IDENTIFIERS: '[]',
      }

      const makeConf = () =>
        makeConfig({ logger, env: config as unknown as NodeJS.ProcessEnv })

      expect(makeConf).toThrow(
        'Neither MESSAGES_LOCATION nor VALIDATOR_EXIT_WEBHOOK are defined. Please set one of them.'
      )
    })
  })

  describe('staking module identification validation', () => {
    test('should not throw when only STAKING_MODULE_ID is provided', () => {
      const config = {
        ...configBase,
        VALIDATOR_EXIT_WEBHOOK: 'http://webhook',
        STAKING_MODULE_ID: '123',
      }

      const makeConf = () =>
        makeConfig({ logger, env: config as unknown as NodeJS.ProcessEnv })

      expect(makeConf).not.toThrow()

      const configResult = makeConf()
      expect(configResult.STAKING_MODULE_IDS).toEqual(['123'])
    })

    test('should throw when STAKING_MODULE_ID is missing in legacy mode', () => {
      const config = {
        ...configBase,
        VALIDATOR_EXIT_WEBHOOK: 'http://webhook',
        STAKING_MODULE_ID: undefined,
      }

      const makeConf = () =>
        makeConfig({ logger, env: config as unknown as NodeJS.ProcessEnv })

      expect(makeConf).toThrow(/EJECTOR_SCOPE or STAKING_MODULE_ID/)
    })
  })

  describe('ejector scope normalization', () => {
    const makeConf = (config: Record<string, unknown>) =>
      makeConfig({ logger, env: config as unknown as NodeJS.ProcessEnv })

    test('normalizes EJECTOR_SCOPE and derives compatibility ids', () => {
      const config = {
        ...configBase,
        VALIDATOR_EXIT_WEBHOOK: 'http://webhook',
        EJECTOR_SCOPE: '{"1":[0,1],"4":[2]}',
      }

      const result = makeConf(config)

      expect(result.EJECTOR_SCOPE).toEqual([
        { stakingModuleId: '1', operatorIds: [0, 1] },
        { stakingModuleId: '4', operatorIds: [2] },
      ])
      expect(result.STAKING_MODULE_IDS).toEqual(['1', '4'])
      expect(result.OPERATOR_IDS).toEqual([0, 1, 2])
    })

    test('EJECTOR_SCOPE wins over legacy module and operator vars', () => {
      const config = {
        ...configBase,
        VALIDATOR_EXIT_WEBHOOK: 'http://webhook',
        STAKING_MODULE_ID: '99',
        OPERATOR_ID: '99',
        OPERATOR_IDENTIFIERS: '[98, 99]',
        EJECTOR_SCOPE: '{"1":[0],"4":[2]}',
      }

      const result = makeConf(config)

      expect(result.EJECTOR_SCOPE).toEqual([
        { stakingModuleId: '1', operatorIds: [0] },
        { stakingModuleId: '4', operatorIds: [2] },
      ])
      expect(result.STAKING_MODULE_IDS).toEqual(['1', '4'])
      expect(result.OPERATOR_IDS).toEqual([0, 2])
    })

    test('EJECTOR_SCOPE ignores invalid legacy module and operator vars', () => {
      const config = {
        ...configBase,
        VALIDATOR_EXIT_WEBHOOK: 'http://webhook',
        STAKING_MODULE_ID: 'bad',
        OPERATOR_ID: 'bad',
        OPERATOR_IDENTIFIERS: 'not-json',
        EJECTOR_SCOPE: '{"1":[0],"4":[2]}',
      }

      const result = makeConf(config)

      expect(result.EJECTOR_SCOPE).toEqual([
        { stakingModuleId: '1', operatorIds: [0] },
        { stakingModuleId: '4', operatorIds: [2] },
      ])
      expect(result.STAKING_MODULE_IDS).toEqual(['1', '4'])
      expect(result.OPERATOR_IDS).toEqual([0, 2])
    })

    test('rejects invalid EJECTOR_SCOPE values', () => {
      const cases = [
        ['{}', /at least one staking module/],
        ['{"1":[]}', /at least one operator id/],
        ['{"abc":[1]}', /staking module id must be a non-negative integer/],
        ['{"-1":[1]}', /staking module id must be a non-negative integer/],
        ['{"1.5":[1]}', /staking module id must be a non-negative integer/],
        ['{"1":["bad"]}', /operators for staking module 1/],
        ['{"1":[-1]}', /operators for staking module 1/],
        ['{"1":[1.5]}', /operators for staking module 1/],
      ] as const

      for (const [scope, error] of cases) {
        expect(() =>
          makeConf({
            ...configBase,
            VALIDATOR_EXIT_WEBHOOK: 'http://webhook',
            EJECTOR_SCOPE: scope,
          })
        ).toThrow(error)
      }
    })

    test('throws when legacy module or operator config is missing', () => {
      const withoutStakingModule = { ...configBase }
      delete (withoutStakingModule as Partial<typeof configBase>)
        .STAKING_MODULE_ID

      const withoutOperator = {
        ...configBase,
      } as typeof configBase & { OPERATOR_IDENTIFIERS?: string }
      delete (withoutOperator as Partial<typeof withoutOperator>).OPERATOR_ID
      delete (withoutOperator as Partial<typeof withoutOperator>)
        .OPERATOR_IDENTIFIERS

      expect(() =>
        makeConf({
          ...withoutStakingModule,
          VALIDATOR_EXIT_WEBHOOK: 'http://webhook',
        })
      ).toThrow(/EJECTOR_SCOPE or STAKING_MODULE_ID/)

      expect(() =>
        makeConf({
          ...withoutOperator,
          VALIDATOR_EXIT_WEBHOOK: 'http://webhook',
        })
      ).toThrow(/EJECTOR_SCOPE, OPERATOR_ID or OPERATOR_IDENTIFIERS/)
    })
  })

  describe('values from *_FILE variables', () => {
    const elPath = join(tmpdir(), `execution-node-${process.pid}.txt`)
    const clPath = join(tmpdir(), `consensus-node-${process.pid}.txt`)
    const webhookPath = join(tmpdir(), `exit-webhook-${process.pid}.txt`)

    afterEach(() => {
      rmSync(elPath, { force: true })
      rmSync(clPath, { force: true })
      rmSync(webhookPath, { force: true })
    })

    test('EXECUTION_NODE_FILE and CONSENSUS_NODE_FILE with a line feed', () => {
      writeFileSync(elPath, 'http://el-a:8545, http://el-b:8545/\n')
      writeFileSync(clPath, 'http://cl-a:5051\n')

      const config = makeConfig({
        logger,
        env: {
          ...configBase,
          EXECUTION_NODE: undefined,
          CONSENSUS_NODE: undefined,
          EXECUTION_NODE_FILE: elPath,
          CONSENSUS_NODE_FILE: clPath,
          MESSAGES_LOCATION: 'messages',
        } as unknown as NodeJS.ProcessEnv,
      })

      expect(config.EXECUTION_NODE).toEqual([
        'http://el-a:8545',
        'http://el-b:8545',
      ])
      expect(config.CONSENSUS_NODE).toEqual(['http://cl-a:5051'])
    })

    test('CONSENSUS_NODE_FILE in the validation config', () => {
      writeFileSync(clPath, 'http://cl-a:5051\n')

      const config = makeValidationConfig({
        env: {
          CONSENSUS_NODE_FILE: clPath,
          MESSAGES_LOCATION: 'messages',
        } as unknown as NodeJS.ProcessEnv,
      })

      expect(config.CONSENSUS_NODE).toEqual(['http://cl-a:5051'])
    })

    test('the validation config is a part of the main config', () => {
      const fixture = 'generated-fixture'
      const env = {
        ...configBase,
        MESSAGES_LOCATION: 'messages',
        MESSAGES_PASSWORD: fixture,
        VALIDATORS_BATCH_SIZE: '8',
      } as unknown as NodeJS.ProcessEnv

      expect(makeConfig({ logger, env })).toMatchObject(
        makeValidationConfig({ env })
      )
    })

    test('VALIDATOR_EXIT_WEBHOOK_FILE', () => {
      writeFileSync(webhookPath, 'http://webhook/secret-path')

      const config = makeConfig({
        logger,
        env: {
          ...configBase,
          VALIDATOR_EXIT_WEBHOOK_FILE: webhookPath,
        } as unknown as NodeJS.ProcessEnv,
      })

      expect(config.VALIDATOR_EXIT_WEBHOOK).toBe('http://webhook/secret-path')
    })

    test('unreadable EXECUTION_NODE_FILE throws', () => {
      const makeConf = () =>
        makeConfig({
          logger,
          env: {
            ...configBase,
            EXECUTION_NODE: undefined,
            EXECUTION_NODE_FILE: '/nonexistent/execution-node.txt',
            MESSAGES_LOCATION: 'messages',
          } as unknown as NodeJS.ProcessEnv,
        })

      expect(makeConf).toThrow('Unable to load EXECUTION_NODE_FILE')
    })
  })
})

describe('logger config module', () => {
  test('exact secret values', () => {
    const env = {
      LOGGER_LEVEL: 'info',
      LOGGER_FORMAT: 'simple',
      LOGGER_SECRETS: `["secret"]`,
    } as NodeJS.ProcessEnv

    const makeConf = () => makeLoggerConfig({ env })

    expect(makeConf).not.toThrow()

    const config = makeConf()

    expect(config.LOGGER_SECRETS).toEqual(['secret'])
  })

  test('LOGGER_FORMAT defaults to json', () => {
    const config = makeLoggerConfig({ env: {} as NodeJS.ProcessEnv })

    expect(config.LOGGER_FORMAT).toBe('json')
  })

  test('invalid logger secrets config', () => {
    const env = {
      LOGGER_LEVEL: 'info',
      LOGGER_FORMAT: 'simple',
      LOGGER_SECRETS: `["secret"`,
    } as NodeJS.ProcessEnv

    const makeConf = () => makeLoggerConfig({ env })

    expect(makeConf).toThrowError(
      'Please, setup LOGGER_SECRETS. Example: ["EXECUTION_NODE","CONSENSUS_NODE"]'
    )
  })

  test('the invalid logger secrets error carries no value', () => {
    const errorOf = (LOGGER_SECRETS: string) => {
      try {
        makeLoggerConfig({ env: { LOGGER_SECRETS } as NodeJS.ProcessEnv })
      } catch (error) {
        return error
      }
      throw new Error('expected a validation error')
    }

    const unparsable = errorOf('["generated-literal-secret"')
    expect(unparsable.validatedData).toBeUndefined()
    expect(JSON.stringify(unparsable)).not.toContain('generated-literal-secret')

    const nonString = errorOf('[1234567890]')
    expect(nonString.validatedData).toBeUndefined()
    expect(nonString.message).toBe('Every LOGGER_SECRETS item must be a string')
  })

  test('secret env vars are masked without LOGGER_SECRETS', () => {
    const env = {
      EXECUTION_NODE: 'https://el.example/generated-el-key/',
      MESSAGES_PASSWORD_FILE: '/nonexistent/generated-password-file',
    } as NodeJS.ProcessEnv

    expect(resolveAutomaticLoggerSecrets(env)).toEqual([
      'https://el.example/generated-el-key/',
      'https://el.example/generated-el-key',
    ])
  })

  test('dynamic secret values', () => {
    const env = {
      LOGGER_LEVEL: 'info',
      LOGGER_FORMAT: 'simple',
      LOGGER_SECRETS: `["LOGGER_FORMAT"]`,
    } as NodeJS.ProcessEnv

    const makeConf = () => makeLoggerConfig({ env })

    expect(makeConf).not.toThrow()

    const config = makeConf()

    expect(config.LOGGER_SECRETS).toEqual(['simple'])
  })

  test('exact and dynamic secret values', () => {
    const env = {
      LOGGER_LEVEL: 'info',
      LOGGER_FORMAT: 'simple',
      LOGGER_SECRETS: `["LOGGER_FORMAT","secret"]`,
    } as NodeJS.ProcessEnv

    const makeConf = () => makeLoggerConfig({ env })

    expect(makeConf).not.toThrow()

    const config = makeConf()

    expect(config.LOGGER_SECRETS).toEqual(['simple', 'secret'])
  })

  test('dynamic multi-url secrets include individual normalized endpoints', () => {
    const env = {
      LOGGER_LEVEL: 'info',
      LOGGER_FORMAT: 'simple',
      LOGGER_SECRETS: `["EXECUTION_NODE","CONSENSUS_NODE"]`,
      EXECUTION_NODE:
        'https://el-a.example/secret-el-token-a/, https://el-b.example/secret-el-token-b//',
      CONSENSUS_NODE:
        'https://cl-a.example/secret-cl-token-a,http://cl-b.example/secret-cl-token-b/',
    } as NodeJS.ProcessEnv

    const makeConf = () => makeLoggerConfig({ env })

    expect(makeConf).not.toThrow()

    const config = makeConf()

    expect(config.LOGGER_SECRETS).toEqual([
      env.EXECUTION_NODE,
      'https://el-a.example/secret-el-token-a',
      'https://el-b.example/secret-el-token-b',
      env.CONSENSUS_NODE,
      'https://cl-a.example/secret-cl-token-a',
      'http://cl-b.example/secret-cl-token-b',
    ])
  })

  test('secret env vars are masked without LOGGER_SECRETS', () => {
    const passwordPath = join(tmpdir(), `messages-password-${process.pid}.txt`)
    writeFileSync(passwordPath, 'messages-password\n')

    try {
      const env = {
        EXECUTION_NODE:
          'https://el-a.example/el-key-a/, https://el-b.example/el-key-b',
        CONSENSUS_NODE: 'https://cl.example/cl-key',
        MESSAGES_PASSWORD_FILE: passwordPath,
        WEBHOOK_TOKEN: 'webhook-token',
      } as NodeJS.ProcessEnv

      const config = makeLoggerConfig({ env })

      expect(config.LOGGER_SECRETS).toEqual([
        env.EXECUTION_NODE,
        'https://el-a.example/el-key-a',
        'https://el-b.example/el-key-b',
        env.CONSENSUS_NODE,
        'messages-password\n',
        'webhook-token',
      ])
    } finally {
      rmSync(passwordPath)
    }
  })

  test('dynamic multi-url secrets redact normalized config arrays in json logs', () => {
    const env = {
      ...configBase,
      MESSAGES_LOCATION: 'messages',
      LOGGER_LEVEL: 'info',
      LOGGER_FORMAT: 'json',
      LOGGER_SECRETS: `["EXECUTION_NODE","CONSENSUS_NODE"]`,
      EXECUTION_NODE:
        'https://el-a.example/secret-el-token-a/, https://el-b.example/secret-el-token-b//',
      CONSENSUS_NODE:
        'https://cl-a.example/secret-cl-token-a,http://cl-b.example/secret-cl-token-b/',
    } as unknown as NodeJS.ProcessEnv

    const loggerConfig = makeLoggerConfig({ env })
    const logger = makeLogger({
      level: loggerConfig.LOGGER_LEVEL,
      format: loggerConfig.LOGGER_FORMAT,
      sanitizer: {
        secrets: loggerConfig.LOGGER_SECRETS,
      },
    })
    const appConfig = makeConfig({ logger, env })
    const info = vi.spyOn(console, 'log').mockImplementation(() => undefined)

    try {
      logger.info('startup', { ...appConfig })

      const output = String(info.mock.calls[0][0])
      expect(output).toContain('*'.repeat('https://el-a.example'.length))
      expect(output).not.toContain('https://el-a.example/secret-el-token-a')
      expect(output).not.toContain('https://el-b.example/secret-el-token-b')
      expect(output).not.toContain('https://cl-a.example/secret-cl-token-a')
      expect(output).not.toContain('http://cl-b.example/secret-cl-token-b')
      expect(output).not.toContain('secret-el-token-a')
      expect(output).not.toContain('secret-el-token-b')
      expect(output).not.toContain('secret-cl-token-a')
      expect(output).not.toContain('secret-cl-token-b')
    } finally {
      info.mockRestore()
    }
  })
})

describe('webhook processor config', () => {
  test('no token by default', () => {
    const config = makeWebhookProcessorConfig({
      env: {} as NodeJS.ProcessEnv,
    })

    expect(config.WEBHOOK_TOKEN).toBeUndefined()
  })

  test('token from WEBHOOK_TOKEN', () => {
    const config = makeWebhookProcessorConfig({
      env: { WEBHOOK_TOKEN: 'secret-token' } as NodeJS.ProcessEnv,
    })

    expect(config.WEBHOOK_TOKEN).toBe('secret-token')
  })

  test('token from WEBHOOK_TOKEN_FILE file', () => {
    const tokenPath = join(tmpdir(), `webhook-token-${process.pid}.txt`)
    writeFileSync(tokenPath, 'secret-token-from-file\n')

    try {
      const config = makeWebhookProcessorConfig({
        env: { WEBHOOK_TOKEN_FILE: tokenPath } as NodeJS.ProcessEnv,
      })

      expect(config.WEBHOOK_TOKEN).toBe('secret-token-from-file')
    } finally {
      rmSync(tokenPath)
    }
  })

  test('WEBHOOK_TOKEN takes precedence over WEBHOOK_TOKEN_FILE', () => {
    const tokenPath = join(tmpdir(), `webhook-token-${process.pid}.txt`)
    writeFileSync(tokenPath, 'secret-token-from-file')

    try {
      const config = makeWebhookProcessorConfig({
        env: {
          WEBHOOK_TOKEN: 'secret-token',
          WEBHOOK_TOKEN_FILE: tokenPath,
        } as NodeJS.ProcessEnv,
      })

      expect(config.WEBHOOK_TOKEN).toBe('secret-token')
    } finally {
      rmSync(tokenPath)
    }
  })

  test('header defaults to Authorization', () => {
    const config = makeWebhookProcessorConfig({
      env: {} as NodeJS.ProcessEnv,
    })

    expect(config.WEBHOOK_HEADER).toBe('Authorization')
  })

  test('header from WEBHOOK_HEADER', () => {
    const config = makeWebhookProcessorConfig({
      env: { WEBHOOK_HEADER: 'X-Api-Key' } as NodeJS.ProcessEnv,
    })

    expect(config.WEBHOOK_HEADER).toBe('X-Api-Key')
  })

  test.each(['', '   '])('defaults blank settings %#', (value) => {
    const config = makeWebhookProcessorConfig({
      env: {
        WEBHOOK_HEADER: value,
        WEBHOOK_ABORT_TIMEOUT_MS: value,
        WEBHOOK_MAX_RETRIES: value,
      } as NodeJS.ProcessEnv,
    })

    expect(config.WEBHOOK_HEADER).toBe('Authorization')
    expect(config.WEBHOOK_ABORT_TIMEOUT_MS).toBe(10_000)
    expect(config.WEBHOOK_MAX_RETRIES).toBe(0)
  })

  test('unreadable WEBHOOK_TOKEN_FILE throws', () => {
    const makeConf = () =>
      makeWebhookProcessorConfig({
        env: {
          WEBHOOK_TOKEN_FILE: '/nonexistent/webhook-token.txt',
        } as NodeJS.ProcessEnv,
      })

    expect(makeConf).toThrow('Unable to load WEBHOOK_TOKEN_FILE')
  })
})
