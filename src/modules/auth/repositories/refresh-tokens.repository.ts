import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import { Op, type Transaction } from 'sequelize';

import { RefreshToken } from '../models/refresh-token.model';

export interface CreateRefreshTokenData {
  id: string;
  userId: string;
  familyId: string;
  tokenHash: string;
  expiresAt: Date;
}

@Injectable()
export class RefreshTokensRepository {
  constructor(
    @InjectModel(RefreshToken)
    private readonly refreshTokenModel: typeof RefreshToken,
  ) {}

  findById(
    id: string,
    transaction?: Transaction,
  ): Promise<RefreshToken | null> {
    return this.refreshTokenModel.findByPk(id, { transaction });
  }

  create(
    data: CreateRefreshTokenData,
    transaction?: Transaction,
  ): Promise<RefreshToken> {
    return this.refreshTokenModel.create(data, { transaction });
  }

  /**
   * Atomically revokes a token only if it is still active. Returns true when
   * this call performed the revocation. Two concurrent refreshes with the same
   * token cannot both get `true`: PostgreSQL serialises the row update and the
   * loser sees `revoked_at` already set.
   */
  async revokeIfActive(
    id: string,
    replacedByTokenId: string | null,
    transaction?: Transaction,
  ): Promise<boolean> {
    const now = new Date();
    const [affected] = await this.refreshTokenModel.update(
      { revokedAt: now, replacedByTokenId },
      {
        where: {
          id,
          revokedAt: { [Op.is]: null },
          expiresAt: { [Op.gt]: now },
        },
        transaction,
      },
    );
    return affected === 1;
  }

  async revokeFamily(
    familyId: string,
    transaction?: Transaction,
  ): Promise<number> {
    const [affected] = await this.refreshTokenModel.update(
      { revokedAt: new Date() },
      { where: { familyId, revokedAt: { [Op.is]: null } }, transaction },
    );
    return affected;
  }

  async revokeAllForUser(
    userId: string,
    transaction?: Transaction,
  ): Promise<number> {
    const [affected] = await this.refreshTokenModel.update(
      { revokedAt: new Date() },
      { where: { userId, revokedAt: { [Op.is]: null } }, transaction },
    );
    return affected;
  }
}
