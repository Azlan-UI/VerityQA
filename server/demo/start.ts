import { Logger } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import net from 'node:net';
import { AppModule } from '../src/app.module';
import { TargetConnector } from '../src/common/target-safety/guarded-proxy';
import { HostResolver } from '../src/common/target-safety/host-resolver';
import { WorkerModule } from '../src/jobs/worker.module';
import { configureApp } from '../src/setup-app';
import { SHOP_HOST, startShop } from './shop';

/**
 * Starts the API, the worker and the demo shop in one process.
 *
 * VerityQA refuses targets on this computer, and that rule is not changed
 * here. The one exception is the demo shop, which this script starts itself:
 * its reserved name leads to it, and every other target goes through the
 * normal checks. The real API and worker do not contain this exception.
 */
const SHOP_ADDRESS = '93.184.216.34'; // Stands for the shop; never contacted.

class DemoResolver extends HostResolver {
  resolve(hostname: string): Promise<string[]> {
    return hostname === SHOP_HOST
      ? Promise.resolve([SHOP_ADDRESS])
      : super.resolve(hostname);
  }
}

class DemoConnector extends TargetConnector {
  constructor(private readonly shopPort: number) {
    super();
  }

  connect(addresses: string[], port: number): net.Socket {
    return addresses.includes(SHOP_ADDRESS)
      ? net.connect(this.shopPort, '127.0.0.1')
      : super.connect(addresses, port);
  }
}

async function main(): Promise<void> {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('The demo must not run in production');
  }
  const shop = await startShop();
  const build = (module: typeof AppModule | typeof WorkerModule) =>
    Test.createTestingModule({ imports: [module] })
      .setLogger(new Logger())
      .overrideProvider(HostResolver)
      .useValue(new DemoResolver())
      .overrideProvider(TargetConnector)
      .useValue(new DemoConnector(shop.port))
      .compile();

  const api = (await build(AppModule)).createNestApplication();
  configureApp(api);
  const worker = await build(WorkerModule);
  await worker.init();
  const port = Number(process.env.PORT ?? 3000);
  await api.listen(port);

  let stopping = false;
  const stop = () => {
    if (stopping) return;
    stopping = true;
    void Promise.allSettled([api.close(), worker.close(), shop.close()]).then(
      () => process.exit(0),
    );
  };
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);

  Logger.log(`API and worker: http://localhost:${port}/api`, 'Demo');
  Logger.log(
    `Demo shop: http://${SHOP_HOST} for VerityQA, http://localhost:${shop.port} for your browser`,
    'Demo',
  );
}

main().catch((error: unknown) => {
  Logger.error(
    'Failed to start the demo',
    error instanceof Error ? error.stack : undefined,
    'Demo',
  );
  process.exit(1);
});
