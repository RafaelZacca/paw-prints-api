import type { PrismaService as PrismaServiceType } from './prisma.service';

/**
 * Loads the service, and with it the generated client, in a fresh module registry. Nothing in this file imports the
 * client at the top, so the first load happens inside the test, after the test has taken its snapshot of process.env.
 */
function loadPrismaService(): typeof PrismaServiceType {
  let service: typeof PrismaServiceType | undefined;
  jest.isolateModules(() => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    service = (require('./prisma.service') as typeof import('./prisma.service')).PrismaService;
  });
  return service as typeof PrismaServiceType;
}

describe('PrismaService', () => {
  it('should not add any variable from a .env file to process.env when the client is loaded and constructed', () => {
    const before = { ...process.env };

    const PrismaService = loadPrismaService();
    // Constructing the client does not connect, so no database is needed.
    new PrismaService();

    expect(process.env).toEqual(before);
  });

  it('should connect on module init and disconnect on module destroy', async () => {
    const PrismaService = loadPrismaService();
    const service = new PrismaService();
    const connect = jest.spyOn(service, '$connect').mockResolvedValue();
    const disconnect = jest.spyOn(service, '$disconnect').mockResolvedValue();

    await service.onModuleInit();
    expect(connect).toHaveBeenCalledTimes(1);
    expect(disconnect).not.toHaveBeenCalled();

    await service.onModuleDestroy();
    expect(disconnect).toHaveBeenCalledTimes(1);
  });
});
