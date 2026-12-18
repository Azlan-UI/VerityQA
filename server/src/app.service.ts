import { Injectable } from '@nestjs/common';

export interface ApiInfo {
  name: string;
  version: string;
  status: 'ok';
}

@Injectable()
export class AppService {
  getInfo(): ApiInfo {
    return {
      name: 'VerityQA API',
      version: '0.1.0',
      status: 'ok',
    };
  }
}
