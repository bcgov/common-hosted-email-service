const Problem = require('api-problem');

// Avoid opening real database and Redis connections
jest.mock('../../../src/services/dataConn');
jest.mock('../../../src/services/queueConn');

const ChesService = require('../../../src/services/chesSvc');
const { UncancellableError } = require('../../../src/services/queueSvc');

describe('findCancelMessages', () => {
  const client = 'client';
  let chesService;

  beforeEach(() => {
    chesService = new ChesService();
    chesService.dataService = {
      findMessagesByQuery: jest.fn().mockResolvedValue([{ messageId: 'msg1' }, { messageId: 'msg2' }])
    };
    chesService.queueService = {
      removeJob: jest.fn()
    };
  });

  it('should try to remove every matching message', async () => {
    chesService.queueService.removeJob.mockResolvedValue(true);

    await chesService.findCancelMessages(client, undefined, undefined, 'tag');

    expect(chesService.queueService.removeJob).toHaveBeenCalledTimes(2);
    expect(chesService.queueService.removeJob).toHaveBeenCalledWith(client, 'msg1');
    expect(chesService.queueService.removeJob).toHaveBeenCalledWith(client, 'msg2');
  });

  it('should skip a message that is no longer cancellable', async () => {
    chesService.queueService.removeJob
      .mockRejectedValueOnce(new UncancellableError('Message msg1 is not cancellable.'))
      .mockResolvedValueOnce(true);

    await expect(chesService.findCancelMessages(client, undefined, undefined, 'tag')).resolves.toBeUndefined();
  });

  it('should report an unexpected queue error instead of leaving it unhandled', async () => {
    chesService.queueService.removeJob.mockRejectedValue(new Error('queue unavailable'));

    const result = chesService.findCancelMessages(client, undefined, undefined, 'tag');

    await expect(result).rejects.toBeInstanceOf(Problem);
    await expect(result).rejects.toMatchObject({ status: 500 });
  });
});
