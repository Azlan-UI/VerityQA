import { ConflictException, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { ApplicationConnection } from '../database/entities/application-connection.entity';
import { ConnectionStatus } from '../database/entities/connection.enums';
import { Environment } from '../database/entities/environment.entity';
import {
  EnvironmentStatus,
  type EnvironmentType,
} from '../database/entities/environment.enums';
import { CredentialsCipher, type TestCredentials } from './credentials-cipher';

export interface RunTarget {
  baseUrl: string;
  allowedHosts: string[];
}

interface RunSettings {
  connectionId: string;
  environmentId: string | null;
  baseUrl: string;
  configJson: { environmentType: EnvironmentType };
}

/** Gives the worker the target of a run and the stored test account. */
@Injectable()
export class RunTargetService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly cipher: CredentialsCipher,
  ) {}

  /** Settings may have changed while the run was waiting, so check again. */
  async load(run: RunSettings): Promise<{
    target: RunTarget;
    environment: Environment;
    account: TestCredentials | null;
  }> {
    const connection = await this.dataSource
      .getRepository(ApplicationConnection)
      .findOneByOrFail({ id: run.connectionId });
    if (connection.status !== ConnectionStatus.ACTIVE) {
      throw new ConflictException('The connection was archived');
    }
    const environment = run.environmentId
      ? await this.dataSource
          .getRepository(Environment)
          .createQueryBuilder('environment')
          .addSelect('environment.credentialsEncrypted')
          .where('environment.id = :id', { id: run.environmentId })
          .getOne()
      : null;
    if (
      environment?.status !== EnvironmentStatus.ENABLED ||
      environment.baseUrl !== run.baseUrl ||
      environment.type !== run.configJson.environmentType
    ) {
      throw new ConflictException(
        'The environment was changed, disabled or deleted after this run was started',
      );
    }
    return {
      target: { baseUrl: run.baseUrl, allowedHosts: connection.allowedHosts },
      environment,
      account: this.decrypt(environment),
    };
  }

  private decrypt({
    id,
    credentialsEncrypted,
  }: Environment): TestCredentials | null {
    if (!credentialsEncrypted) return null;
    try {
      return this.cipher.decrypt(credentialsEncrypted, id);
    } catch {
      throw new ConflictException(
        'The stored test account cannot be read. Save it again.',
      );
    }
  }
}
