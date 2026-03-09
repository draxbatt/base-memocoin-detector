/**
 * Scoring algorithm
 * Combines all signals into a 0-100 score
 */

import { Logger } from 'winston';
import { SCORING_WEIGHTS, ALERT_SCORE_THRESHOLDS } from '@/../../config/constants';
import { WalletAnalysisResult } from '@/analyzers/wallet-analyzer';
import { CreatorMetrics } from '@/analyzers/creator-history';
import { LiquidityMetrics } from '@/analyzers/liquidity';

export interface ScoreComponentsBreakdown {
  holderScore: number;
  creatorScore: number;
  liquidityScore: number;
  pumpScore: number;
  finalScore: number;
  riskFactors: string[];
}

export class ScoringEngine {
  constructor(private logger: Logger) {}

  /**
   * Calculate comprehensive token score
   * TODO: Implement full algorithm with all signals
   */
  async calculateScore(
    walletAnalysis: WalletAnalysisResult,
    creatorMetrics: CreatorMetrics,
    liquidityMetrics: LiquidityMetrics,
    pumpMetrics?: { multiplier24h: number; growthRate: number },
  ): Promise<ScoreComponentsBreakdown> {
    this.logger.debug('Calculating token score');

    const holderScore = this.scoreHolders(walletAnalysis);
    const creatorScore = this.scoreCreator(creatorMetrics);
    const liquidityScore = this.scoreLiquidity(liquidityMetrics);
    const pumpScore = this.scorePump(pumpMetrics);

    const finalScore =
      (holderScore * SCORING_WEIGHTS.holderDistribution +
        creatorScore * SCORING_WEIGHTS.creatorHistory +
        liquidityScore * SCORING_WEIGHTS.liquidityAnalysis +
        pumpScore * SCORING_WEIGHTS.pumpSpeed) /
      100;

    const riskFactors = this.identifyRiskFactors(
      walletAnalysis,
      creatorMetrics,
      liquidityMetrics,
    );

    return {
      holderScore,
      creatorScore,
      liquidityScore,
      pumpScore,
      finalScore: Math.round(finalScore),
      riskFactors,
    };
  }

  /**
   * Score holder distribution (0-100)
   */
  private scoreHolders(analysis: WalletAnalysisResult): number {
    // Better = lower concentration, more diverse holders
    // Implementation pending
    return Math.max(0, 100 - analysis.topHolderConcentration);
  }

  /**
   * Score creator credibility (0-100)
   */
  private scoreCreator(metrics: CreatorMetrics): number {
    // Better = higher success rate
    // Implementation pending
    return metrics.credibilityScore;
  }

  /**
   * Score liquidity safety (0-100)
   */
  private scoreLiquidity(metrics: LiquidityMetrics): number {
    // Better = locked, sufficient amount, safe duration
    // Implementation pending
    return metrics.safetyScore;
  }

  /**
   * Score pump velocity (0-100, lower is better for safety)
   */
  private scorePump(metrics?: { multiplier24h: number; growthRate: number }): number {
    if (!metrics) return 50; // Neutral if no pump data

    // Implementation pending
    return 50;
  }

  /**
   * Identify and list risk factors
   */
  private identifyRiskFactors(
    walletAnalysis: WalletAnalysisResult,
    creatorMetrics: CreatorMetrics,
    liquidityMetrics: LiquidityMetrics,
  ): string[] {
    const factors: string[] = [];

    if (walletAnalysis.riskLevel === 'danger') {
      factors.push('High holder concentration (potential whale dump)');
    }

    if (creatorMetrics.riskLevel === 'poor') {
      factors.push('Creator has poor track record');
    }

    if (liquidityMetrics.riskLevel === 'danger') {
      factors.push('Insufficient or unlocked liquidity (rug risk)');
    } else if (liquidityMetrics.riskLevel === 'warning') {
      factors.push('Liquidity lock expiring soon');
    }

    return factors;
  }

  /**
   * Determine alert worthiness
   */
  isAlertWorthy(score: number, threshold: number = 60): boolean {
    return score >= threshold;
  }

  /**
   * Get quality tier
   */
  getQualityTier(score: number): string {
    if (score >= ALERT_SCORE_THRESHOLDS.excellent) return 'Excellent';
    if (score >= ALERT_SCORE_THRESHOLDS.good) return 'Good';
    if (score >= ALERT_SCORE_THRESHOLDS.moderate) return 'Moderate';
    if (score >= ALERT_SCORE_THRESHOLDS.low) return 'Low Confidence';
    return 'Very Low';
  }
}

export default ScoringEngine;
