import { readFile } from 'node:fs/promises';
import path from 'node:path';

/**
 * @typedef {object} ProjectConfig
 * @property {string} [baseUrl] - Nonempty string.
 * @property {string} [model] - Nonempty string.
 * @property {string} [apiKeyEnv] - Nonempty string.
 * @property {number} [maxSteps] - Nonnegative integer.
 * @property {number} [maxOutput] - Nonnegative integer.
 * @property {number} [maxToolHistoryBytes] - Nonnegative integer.
 * @property {number} [maxHistoryMessages] - Nonnegative integer.
 * @property {boolean} [verbose] - Boolean.
 * @property {boolean} [showThinking] - Boolean.
 */

/**
 * Loads and validates project configuration from sekrun.config.json.
 * @param {string} cwd - The current working directory.
 * @returns {Promise<ProjectConfig>} The validated configuration object.
 * @throws {Error} If JSON parsing fails or if the root object is invalid.
 */
export async function loadProjectConfig(cwd) {
    const configPath = path.join(cwd, 'sekrun.config.json');

    try {
        const content = await readFile(configPath, 'utf-8');
        let config = JSON.parse(content);

        if (typeof config !== 'object' || config === null || Array.isArray(config)) {
            throw new Error("Root must be a plain object.");
        }

        const allowedKeys = [
            'baseUrl',
            'model',
            'apiKeyEnv',
            'maxSteps',
            'maxOutput',
            'maxToolHistoryBytes',
            'maxHistoryMessages',
            'verbose',
            'showThinking'
        ];

        const validConfig = {};
        
        for (const key in config) {
            if (allowedKeys.includes(key)) {
                const value = config[key];

                switch (key) {
                    case 'baseUrl':
                    case 'model':
                    case 'apiKeyEnv':
                        if (typeof value !== 'string' || value.trim() === '') {
                            throw new Error(`Key ${key} must be a nonempty string.`);
                        }
                        validConfig[key] = value;
                        break;
                    case 'maxSteps':
                    case 'maxOutput':
                    case 'maxToolHistoryBytes':
                    case 'maxHistoryMessages':
                        if (!Number.isInteger(value) || value < 0) {
                            throw new Error(`Key ${key} must be a nonnegative integer.`);
                        }
                        validConfig[key] = value;
                        break;
                    case 'verbose':
                    case 'showThinking':
                        if (typeof value !== 'boolean') {
                            throw new Error(`Key ${key} must be a boolean.`);
                        }
                        validConfig[key] = value;
                        break;
                    default:
                        // Should not happen due to allowedKeys check, but for safety
                        break;
                }
            } else {
                throw new Error(`Unknown key found: ${key}. Allowed keys are: ${allowedKeys.join(', ')}.`);
            }
        }

        return validConfig;

    } catch (error) {
        if (error.code === 'ENOENT') {
            return {};
        }
        throw new Error(`Invalid configuration at ${configPath}: ${error.message}`, { cause: error });
    }
}
