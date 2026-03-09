/**
 * SQLite database schema and ORM
 * Stores analyzed tokens, scores, and alerts
 */

import sqlite3 from 'sqlite3';
import { Logger } from 'winston';
import { DatabaseError } from '@/utils/errors';

export interface TokenRecord {
  id?: number;
  contractAddress: string;
  name: string;
  symbol: string;
  creator: string;
  launchTime: number;
  firstSeen: number;
  lastUpdated: number;
}

export interface AnalysisRecord {
  id?: number;
  tokenId: number;
  score: number;
  holderScore: number;
  creatorScore: number;
  liquidityScore: number;
  pumpScore: number;
  riskFactors: string; // JSON string
  analysisTime: number;
}

export interface AlertRecord {
  id?: number;
  tokenId: number;
  score: number;
  sentTime: number;
  messageId?: string;
}

export class Database {
  private db: sqlite3.Database;

  constructor(dbPath: string, private logger: Logger) {
    this.db = new sqlite3.Database(dbPath);
    this.db.configure('busyTimeout', 5000);
  }

  /**
   * Initialize database schema
   */
  async initialize(): Promise<void> {
    return new Promise((resolve, reject) => {
      this.db.serialize(() => {
        // Tokens table
        this.db.run(
          `
          CREATE TABLE IF NOT EXISTS tokens (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            contractAddress TEXT UNIQUE NOT NULL,
            name TEXT NOT NULL,
            symbol TEXT NOT NULL,
            creator TEXT NOT NULL,
            launchTime INTEGER NOT NULL,
            firstSeen INTEGER NOT NULL,
            lastUpdated INTEGER NOT NULL
          )
        `,
          (err) => {
            if (err) reject(new DatabaseError(`Failed to create tokens table: ${err.message}`));
          },
        );

        // Analyses table
        this.db.run(
          `
          CREATE TABLE IF NOT EXISTS analyses (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            tokenId INTEGER NOT NULL,
            score INTEGER NOT NULL,
            holderScore INTEGER NOT NULL,
            creatorScore INTEGER NOT NULL,
            liquidityScore INTEGER NOT NULL,
            pumpScore INTEGER NOT NULL,
            riskFactors TEXT,
            analysisTime INTEGER NOT NULL,
            FOREIGN KEY(tokenId) REFERENCES tokens(id)
          )
        `,
          (err) => {
            if (err) reject(new DatabaseError(`Failed to create analyses table: ${err.message}`));
          },
        );

        // Alerts table (track what we've alerted on)
        this.db.run(
          `
          CREATE TABLE IF NOT EXISTS alerts (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            tokenId INTEGER NOT NULL,
            score INTEGER NOT NULL,
            sentTime INTEGER NOT NULL,
            messageId TEXT,
            FOREIGN KEY(tokenId) REFERENCES tokens(id)
          )
        `,
          (err) => {
            if (err) reject(new DatabaseError(`Failed to create alerts table: ${err.message}`));
            else {
              this.logger.info('Database schema initialized');
              resolve();
            }
          },
        );
      });
    });
  }

  /**
   * Add or update a token
   */
  async upsertToken(token: TokenRecord): Promise<number> {
    return new Promise((resolve, reject) => {
      const now = Math.floor(Date.now() / 1000);

      this.db.run(
        `
        INSERT INTO tokens (contractAddress, name, symbol, creator, launchTime, firstSeen, lastUpdated)
        VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(contractAddress) DO UPDATE SET lastUpdated = ?
      `,
        [token.contractAddress, token.name, token.symbol, token.creator, token.launchTime, now, now, now],
        function (err) {
          if (err) reject(new DatabaseError(`Failed to upsert token: ${err.message}`));
          else resolve(this.lastID);
        },
      );
    });
  }

  /**
   * Record an analysis
   */
  async recordAnalysis(analysis: AnalysisRecord): Promise<void> {
    return new Promise((resolve, reject) => {
      const now = Math.floor(Date.now() / 1000);

      this.db.run(
        `
        INSERT INTO analyses (tokenId, score, holderScore, creatorScore, liquidityScore, pumpScore, riskFactors, analysisTime)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `,
        [
          analysis.tokenId,
          analysis.score,
          analysis.holderScore,
          analysis.creatorScore,
          analysis.liquidityScore,
          analysis.pumpScore,
          analysis.riskFactors,
          now,
        ],
        (err) => {
          if (err) reject(new DatabaseError(`Failed to record analysis: ${err.message}`));
          else resolve();
        },
      );
    });
  }

  /**
   * Record an alert
   */
  async recordAlert(tokenId: number, score: number): Promise<void> {
    return new Promise((resolve, reject) => {
      const now = Math.floor(Date.now() / 1000);

      this.db.run(
        `
        INSERT INTO alerts (tokenId, score, sentTime)
        VALUES (?, ?, ?)
      `,
        [tokenId, score, now],
        (err) => {
          if (err) reject(new DatabaseError(`Failed to record alert: ${err.message}`));
          else resolve();
        },
      );
    });
  }

  /**
   * Check if token was already alerted on
   */
  async hasAlertedOn(tokenId: number): Promise<boolean> {
    return new Promise((resolve, reject) => {
      this.db.get(
        'SELECT id FROM alerts WHERE tokenId = ?',
        [tokenId],
        (err, row: any) => {
          if (err) reject(new DatabaseError(`Failed to check alert history: ${err.message}`));
          else resolve(!!row);
        },
      );
    });
  }

  /**
   * Close database connection
   */
  async close(): Promise<void> {
    return new Promise((resolve, reject) => {
      this.db.close((err) => {
        if (err) reject(new DatabaseError(`Failed to close database: ${err.message}`));
        else resolve();
      });
    });
  }
}

export default Database;
