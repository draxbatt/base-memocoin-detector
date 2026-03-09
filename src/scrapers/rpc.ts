/**
 * RPC integration for Base chain data fetching
 * Handles ethers.js connections and on-chain queries
 */

import { ethers } from 'ethers';
import { Logger } from 'winston';
import { RpcError } from '@/utils/errors';

export class RpcClient {
  private provider: ethers.Provider;

  constructor(rpcUrl: string, private logger: Logger) {
    this.provider = new ethers.JsonRpcProvider(rpcUrl);
  }

  /**
   * Get current block number
   */
  async getBlockNumber(): Promise<number> {
    try {
      return await this.provider.getBlockNumber();
    } catch (error) {
      this.logger.error('Failed to get block number', error);
      throw new RpcError('Failed to get block number', error as Error);
    }
  }

  /**
   * Fetch holder distribution for a token
   * TODO: Implement ERC20 Transfer event scanning or third-party API
   */
  async getTokenHolders(tokenAddress: string): Promise<Map<string, bigint>> {
    this.logger.debug(`Fetching holders for ${tokenAddress}`);
    // Implementation pending
    return new Map();
  }

  /**
   * Fetch liquidity information
   * TODO: Query Uniswap V3 positions or LP token balance
   */
  async getLiquidityInfo(tokenAddress: string): Promise<any> {
    this.logger.debug(`Fetching liquidity for ${tokenAddress}`);
    // Implementation pending
    return null;
  }

  /**
   * Get ERC20 token info
   */
  async getTokenInfo(
    tokenAddress: string,
  ): Promise<{ name: string; symbol: string; decimals: number; totalSupply: bigint }> {
    try {
      const erc20Abi = [
        'function name() public view returns (string)',
        'function symbol() public view returns (string)',
        'function decimals() public view returns (uint8)',
        'function totalSupply() public view returns (uint256)',
      ];

      const contract = new ethers.Contract(tokenAddress, erc20Abi, this.provider);

      return {
        name: await contract.name(),
        symbol: await contract.symbol(),
        decimals: await contract.decimals(),
        totalSupply: await contract.totalSupply(),
      };
    } catch (error) {
      this.logger.error(`Failed to get token info for ${tokenAddress}`, error);
      throw new RpcError(`Failed to get token info`, error as Error);
    }
  }
}

export default RpcClient;
