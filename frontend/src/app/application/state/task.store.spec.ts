import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { Attachment, WorkTask } from '@domain/models';
import { AttachmentGateway } from '@domain/ports/attachment.gateway';
import { CustomValuesGateway, TaskRepository } from '@domain/ports/repositories';
import { makeTask } from '../../testing/factories';
import { AuthorizationService } from '../auth/authorization.service';
import { TaskStore } from './task.store';

const file = (id: string, name = `${id}.pdf`): Attachment => ({ id, name, size: 10, kind: 'document', uploadedAt: '2026-11-02T08:00:00Z', version: 1 });

describe('TaskStore files', () => {
  let store: TaskStore;
  let server: Attachment[];
  let rejectUpload: boolean;
  let accepted: WorkTask;

  beforeEach(async () => {
    server = [file('f1')];
    rejectUpload = false;
    accepted = makeTask({ status: 'accepted', version: 2 });
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        { provide: AuthorizationService, useValue: { can: () => true } },
        { provide: CustomValuesGateway, useValue: {} },
        { provide: TaskRepository, useValue: { listManaged: async () => [makeTask()], accept: async () => accepted } },
        {
          provide: AttachmentGateway,
          useValue: {
            list: async () => [...server],
            upload: async (_owner: unknown, upload: File) => {
              if (rejectUpload) throw new Error('refused');
              const saved = file(`new-${upload.name}`, upload.name);
              server.push(saved);
              return saved;
            },
            remove: async (attachment: Attachment) => {
              server = server.filter((a) => a.id !== attachment.id);
            },
          },
        },
      ],
    });
    store = TestBed.inject(TaskStore);
    await store.load();
  });

  const picked = (name: string): Attachment => ({ ...file(`local-${name}`, name), file: new File(['x'], name) });

  it('loads the files of one task onto it', async () => {
    expect(store.find('t1')?.attachments).toBeUndefined();
    await store.loadFiles('t1');
    expect(store.find('t1')?.attachments?.map((a) => a.id)).toEqual(['f1']);
  });

  it('adds the uploaded files to the task and reports how many the server took', async () => {
    await store.loadFiles('t1');
    expect(await store.addFiles('t1', [picked('a.pdf'), picked('b.pdf')])).toBe(2);
    expect(store.find('t1')?.attachments?.map((a) => a.name)).toEqual(['f1.pdf', 'a.pdf', 'b.pdf']);
  });

  it('adds nothing when the server refuses the upload', async () => {
    await store.loadFiles('t1');
    rejectUpload = true;
    expect(await store.addFiles('t1', [picked('a.pdf')])).toBe(0);
    expect(store.find('t1')?.attachments).toHaveLength(1);
  });

  it('removes a file from the task once the server deleted it', async () => {
    await store.loadFiles('t1');
    await store.removeFile('t1', 'f1');
    expect(store.find('t1')?.attachments).toEqual([]);
    expect(server).toEqual([]);
  });

  it('keeps the files when a command answers with a task that does not carry them', async () => {
    await store.loadFiles('t1');
    store.transition('t1', 'accepted');
    await store.settled();
    const task = store.find('t1');
    expect(task?.status).toBe('accepted');
    expect(task?.attachments?.map((a) => a.id)).toEqual(['f1']);
  });
});
