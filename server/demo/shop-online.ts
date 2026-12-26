import { startShop } from './shop';

/**
 * The demo shop as a public website, so that an online VerityQA can test it
 * like any other site, without the exception that demo/start.ts makes.
 */
startShop(
  Number(process.env.PORT ?? 4000),
  '0.0.0.0',
  process.env.SHOP_OWNERSHIP_TOKEN || undefined,
)
  .then(({ port }) => console.log(`Demo shop listening on port ${port}`))
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  });
