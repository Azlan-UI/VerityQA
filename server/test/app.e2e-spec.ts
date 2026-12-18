import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from './../src/app.module';
import { configureApp } from './../src/setup-app';

describe('AppController (e2e)', () => {
  let app: INestApplication<App>;

  beforeEach(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    configureApp(app);
    await app.init();
  });

  afterEach(async () => {
    await app.close();
  });

  it('GET /api returns API metadata', () => {
    return request(app.getHttpServer()).get('/api').expect(200).expect({
      name: 'VerityQA API',
      version: '0.1.0',
      status: 'ok',
    });
  });

  it('GET /api allows the configured client origin', () => {
    return request(app.getHttpServer())
      .get('/api')
      .set('Origin', 'http://localhost:5173')
      .expect(200)
      .expect('Access-Control-Allow-Origin', 'http://localhost:5173');
  });

  it('GET / returns 404 because routes are prefixed with /api', () => {
    return request(app.getHttpServer()).get('/').expect(404);
  });
});
