/**
 * Telegram notification system
 * Sends structured alerts with token analysis results
 */

import TelegramBot from 'node-telegram-bot-api';
import { Logger } from 'winston';
import { TelegramError } from '@/utils/errors';
import { ScoreComponentsBreakdown } from '@/scoring/score-engine';

export interface AlertMessage {
  tokenName: string;
  tokenSymbol: string;
  contractAddress: string;
  score: number;
  components: ScoreComponentsBreakdown;
  chartUrl?: string;
  dexUrl?: string;
  launchTime: number;
}

export class TelegramNotifier {
  private bot: TelegramBot;
  private chatId: string;
  private lastAlertTime = 0;
  private alertCount = 0;

  constructor(botToken: string, chatId: string, private logger: Logger) {
    this.bot = new TelegramBot(botToken, { polling: false });
    this.chatId = chatId;
  }

  /**
   * Send alert for a new high-scoring token
   * TODO: Implement rate limiting and deduplication
   */
  async sendAlert(alert: AlertMessage): Promise<boolean> {
    try {
      this.logger.info(`Sending alert for ${alert.tokenSymbol}`, { score: alert.score });

      const message = this.formatAlertMessage(alert);

      await this.bot.sendMessage(this.chatId, message, {
        parse_mode: 'HTML',
        disable_web_page_preview: false,
      });

      this.lastAlertTime = Date.now();
      this.alertCount++;

      return true;
    } catch (error) {
      this.logger.error(`Failed to send Telegram alert`, error);
      throw new TelegramError(`Failed to send alert: ${(error as Error).message}`);
    }
  }

  /**
   * Format alert message for Telegram
   */
  private formatAlertMessage(alert: AlertMessage): string {
    const score = alert.score;
    const tier = this.getQualityEmoji(score);

    let message = `${tier} <b>NEW MEMECOIN ALERT</b> ${tier}\n\n`;
    message += `<b>${alert.tokenName}</b> ($${alert.tokenSymbol.toUpperCase()})\n`;
    message += `<code>${alert.contractAddress}</code>\n\n`;

    message += `🎯 <b>SCORE: ${score}/100</b>\n`;
    message += `├ Holders: ${alert.components.holderScore}/100\n`;
    message += `├ Creator: ${alert.components.creatorScore}/100\n`;
    message += `├ Liquidity: ${alert.components.liquidityScore}/100\n`;
    message += `└ Pump Speed: ${alert.components.pumpScore}/100\n\n`;

    if (alert.components.riskFactors.length > 0) {
      message += `⚠️ <b>Risk Factors:</b>\n`;
      alert.components.riskFactors.forEach((factor) => {
        message += `• ${factor}\n`;
      });
      message += '\n';
    }

    if (alert.chartUrl) {
      message += `📈 <a href="${alert.chartUrl}">Chart</a> | `;
    }

    if (alert.dexUrl) {
      message += `🔄 <a href="${alert.dexUrl}">Trade</a>\n`;
    }

    message += `\n⏰ Launched: <code>${new Date(alert.launchTime * 1000).toISOString()}</code>`;

    return message;
  }

  /**
   * Get emoji based on score tier
   */
  private getQualityEmoji(score: number): string {
    if (score >= 80) return '🚀🚀';
    if (score >= 70) return '🚀';
    if (score >= 60) return '📈';
    return '👀';
  }

  /**
   * Check if alert should be rate limited
   */
  isRateLimited(maxPerMinute: number = 10): boolean {
    const oneMinuteAgo = Date.now() - 60000;
    if (this.lastAlertTime < oneMinuteAgo) {
      this.alertCount = 0; // Reset counter
    }
    return this.alertCount >= maxPerMinute;
  }

  /**
   * Send test alert (for verification)
   */
  async sendTestAlert(): Promise<boolean> {
    try {
      await this.bot.sendMessage(this.chatId, '✅ Bot is online and working!');
      return true;
    } catch (error) {
      this.logger.error('Failed to send test alert', error);
      return false;
    }
  }
}

export default TelegramNotifier;
