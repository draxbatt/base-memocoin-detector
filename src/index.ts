/**
 * Main application entry point
 * Orchestrates all components: scrapers, analyzers, scoring, alerts
 */

import winston from 'winston';
import cron from 'node-cron';
import config from '@/../../config/env';
import { AppLogger } from '@/utils/logger';
import Database from '@/database/db';
import ClankerScraper from '@/scrapers/clanker';
import BankrScraper from '@/scrapers/bankr';
import RpcClient from '@/scrapers/rpc';
import WalletAnalyzer from '@/analyzers/wallet-analyzer';
import CreatorHistoryAnalyzer from '@/analyzers/creator-history';
import LiquidityAnalyzer from '@/analyzers/liquidity';
import ScoringEngine from '@/scoring/score-engine';
import TelegramNotifier from '@/alerts/telegram-notifier';

class MemecoinDetectorBot {
  private logger: AppLogger;
  private db: Database;
  private clanker: ClankerScraper;
  private bankr: BankrScraper;
  private rpc: RpcClient;
  private walletAnalyzer: WalletAnalyzer;
  private creatorAnalyzer: CreatorHistoryAnalyzer;
  private liquidityAnalyzer: LiquidityAnalyzer;
  private scoring: ScoringEngine;
  private telegram: TelegramNotifier;
  private running = false;

  constructor() {
    // Setup Winston logger
    const winstonLogger = winston.createLogger({
      level: config.logging.level,
      format: winston.format.combine(
        winston.format.timestamp(),
        winston.format.errors({ stack: true }),
        winston.format.json(),
      ),
      transports: [
        new winston.transports.Console({
          format: winston.format.combine(
            winston.format.colorize(),
            winston.format.simple(),
          ),
        }),
      ],
    });

    if (config.logging.filePath) {
      winstonLogger.add(
        new winston.transports.File({
          filename: config.logging.filePath,
          maxsize: config.logging.maxSizeMb * 1024 * 1024,
        }),
      );
    }

    this.logger = new AppLogger(winstonLogger);

    // Initialize all modules
    this.db = new Database(config.database.path, winstonLogger);
    this.clanker = new ClankerScraper(winstonLogger);
    this.bankr = new BankrScraper(winstonLogger);
    this.rpc = new RpcClient(config.rpc.url, winstonLogger);
    this.walletAnalyzer = new WalletAnalyzer(winstonLogger);
    this.creatorAnalyzer = new CreatorHistoryAnalyzer(winstonLogger);
    this.liquidityAnalyzer = new LiquidityAnalyzer(winstonLogger);
    this.scoring = new ScoringEngine(winstonLogger);
    this.telegram = new TelegramNotifier(
      config.telegram.botToken,
      config.telegram.chatId,
      winstonLogger,
    );
  }

  /**
   * Start the bot
   */
  async start(): Promise<void> {
    try {
      this.logger.info('Starting Memecoin Detector Bot');

      // Initialize database
      await this.db.initialize();

      // Test Telegram connection
      await this.telegram.sendTestAlert();

      this.running = true;

      // Schedule periodic scans
      this.scheduleScan();

      // Handle graceful shutdown
      process.on('SIGTERM', () => this.shutdown());
      process.on('SIGINT', () => this.shutdown());

      this.logger.info('Bot started successfully', {
        scanInterval: config.scanner.intervalMs,
        minScoreThreshold: config.scanner.minScoreThreshold,
      });
    } catch (error) {
      this.logger.error('Failed to start bot', error);
      process.exit(1);
    }
  }

  /**
   * Schedule periodic scans
   */
  private scheduleScan(): void {
    const intervalSeconds = Math.floor(config.scanner.intervalMs / 1000);
    const cronExpression = `*/${intervalSeconds} * * * * *`; // Every N seconds

    cron.schedule(cronExpression, async () => {
      if (this.running) {
        await this.runScan();
      }
    });

    this.logger.info(`Scan scheduled: every ${intervalSeconds} seconds`);
  }

  /**
   * Run a complete scan cycle
   */
  private async runScan(): Promise<void> {
    try {
      this.logger.debug('Running scan cycle');

      // Fetch new tokens from scrapers
      const clankerTokens = config.scanner.enableClanker ? await this.clanker.fetchLatestLaunches() : [];
      const bankrTokens = config.scanner.enableBankr ? await this.bankr.fetchLatestLaunches() : [];

      const allTokens = [...clankerTokens, ...bankrTokens].slice(0, config.scanner.maxTokensPerScan);

      // Analyze each token
      for (const token of allTokens) {
        try {
          // Store in database
          const tokenId = await this.db.upsertToken({
            contractAddress: token.address,
            name: token.name,
            symbol: token.symbol,
            creator: token.creator,
            launchTime: token.launchTime,
            firstSeen: Math.floor(Date.now() / 1000),
            lastUpdated: Math.floor(Date.now() / 1000),
          });

          // Check if already alerted
          if (await this.db.hasAlertedOn(tokenId)) {
            this.logger.debug(`Already alerted on ${token.symbol}, skipping`);
            continue;
          }

          // Analyze token
          const holders = await this.rpc.getTokenHolders(token.address);
          const walletAnalysis = await this.walletAnalyzer.analyzeHolders(holders);
          const creatorMetrics = await this.creatorAnalyzer.analyzeCreator(token.creator);
          const liquidityMetrics = await this.liquidityAnalyzer.analyzeLiquidity(token.address);

          // Score token
          const scoreResult = await this.scoring.calculateScore(
            walletAnalysis,
            creatorMetrics,
            liquidityMetrics,
          );

          // Record analysis
          await this.db.recordAnalysis({
            tokenId,
            score: scoreResult.finalScore,
            holderScore: scoreResult.holderScore,
            creatorScore: scoreResult.creatorScore,
            liquidityScore: scoreResult.liquidityScore,
            pumpScore: scoreResult.pumpScore,
            riskFactors: JSON.stringify(scoreResult.riskFactors),
          });

          // Alert if score meets threshold
          if (scoreResult.finalScore >= config.scanner.minScoreThreshold) {
            // Check rate limiting
            if (!this.telegram.isRateLimited(config.security.alertRateLimitPerMin)) {
              await this.telegram.sendAlert({
                tokenName: token.name,
                tokenSymbol: token.symbol,
                contractAddress: token.address,
                score: scoreResult.finalScore,
                components: scoreResult,
                launchTime: token.launchTime,
              });

              await this.db.recordAlert(tokenId, scoreResult.finalScore);
            }
          }
        } catch (error) {
          this.logger.warn(`Error analyzing token ${token.symbol}`, error);
          // Continue with next token
        }
      }

      this.logger.debug(`Scan complete. Processed ${allTokens.length} tokens`);
    } catch (error) {
      this.logger.error('Scan cycle failed', error);
      // Continue running despite errors
    }
  }

  /**
   * Graceful shutdown
   */
  private async shutdown(): Promise<void> {
    this.logger.info('Shutting down bot');
    this.running = false;

    try {
      await this.db.close();
      this.logger.info('Bot shut down successfully');
      process.exit(0);
    } catch (error) {
      this.logger.error('Error during shutdown', error);
      process.exit(1);
    }
  }
}

// Start the bot
if (import.meta.url === `file://${process.argv[1]}`) {
  const bot = new MemecoinDetectorBot();
  bot.start();
}

export default MemecoinDetectorBot;
