import { ConsultationsController } from '../src/modules/bookings/consultations.controller';
import { PrismaService } from '../src/prisma/prisma.service';

describe('Consultation queue', () => {
  const consultationRequest = { count: jest.fn(), findMany: jest.fn() };
  const prisma = {
    consultationRequest,
    $transaction: (queries: Promise<unknown>[]) => Promise.all(queries),
  };
  const controller = new ConsultationsController(prisma as unknown as PrismaService);
  const filters = { status: 'pending', days: 0, search: '', page: 1, pageSize: 12 } as const;
  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(new Date('2026-12-30T17:30:00Z'));
    jest.resetAllMocks();
    consultationRequest.count.mockResolvedValue(222);
    consultationRequest.findMany.mockResolvedValue([{ id: 'result' }]);
  });
  afterEach(() => jest.useRealTimers());

  it('paginates after applying the status filter and returns the full count', async () => {
    const result = await controller.search({ ...filters, page: 18 });
    expect(result).toEqual({ total: 222, items: [{ id: 'result' }] });
    expect(consultationRequest.count).toHaveBeenCalledWith({ where: { contactedAt: null } });
    expect(consultationRequest.findMany).toHaveBeenCalledWith({
      where: { contactedAt: null },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip: 204,
      take: 12,
    });
  });
  it.each([
    [1, '2026-12-30T17:00:00Z'],
    [7, '2026-12-24T17:00:00Z'],
  ] as const)('uses Vietnam midnight for %i days', async (days, start) => {
    await controller.search({ ...filters, days, status: 'all' });
    expect(consultationRequest.count).toHaveBeenCalledWith({
      where: { createdAt: { gte: new Date(start), lt: new Date('2026-12-31T17:00:00Z') } },
    });
  });
  it('searches for a formatted phone number and preserves the contacted filter', async () => {
    await controller.search({ ...filters, search: '0900 000-000', status: 'contacted' });
    const { where } = consultationRequest.count.mock.calls[0][0];
    expect(where.contactedAt).toEqual({ not: null });
    expect(where.OR).toContainEqual({ customerPhone: { contains: '0900000000' } });
    expect(consultationRequest.findMany.mock.calls[0][0].where).toEqual(where);
  });
  it('escapes wildcard characters in text searches', async () => {
    await controller.search({ ...filters, search: '  50%_  ' });
    const filter = { contains: '50\\%\\_', mode: 'insensitive' };
    expect(consultationRequest.count.mock.calls[0][0].where.OR).toEqual([
      { customerName: filter },
      { notes: filter },
    ]);
  });
  it('leaves the original mobile list response unchanged', async () => {
    expect(await controller.list('all')).toEqual([{ id: 'result' }]);
    expect(consultationRequest.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: {}, take: 200 }),
    );
  });
});
