import * as api from '../../api';
import type { JobService } from '../contracts';

/** Job service backed by the existing REST API (see ../../api.ts). */
export const httpJobService: JobService = {
  listJobs: api.getJobs,
  getJob: api.getJob,
  createJob: api.createJob,
  updateJob: api.updateJob,
};
