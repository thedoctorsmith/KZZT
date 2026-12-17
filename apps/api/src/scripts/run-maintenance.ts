/**
 * Runs the automatic purges on demand and prints the counters.
 *
 *   docker exec kzzt_api_prod node apps/api/dist/scripts/run-maintenance.js
 *     → database purges + file sweep according to MAINTENANCE_UPLOAD_SWEEP (default: dry run)
 *   … run-maintenance.js --sweep=dry-run | --sweep=on | --sweep=off   (forces the sweep mode)
 */
import { MaintenanceService } from '../services/maintenance.service.js';

const arg = process.argv.find((a) => a.startsWith('--sweep='))?.split('=')[1];
const sweep = arg === 'on' || arg === 'off' || arg === 'dry-run' ? arg : undefined;

MaintenanceService.runAll({ uploadSweep: sweep })
  .then((report) => {
    console.log(JSON.stringify(report, null, 2));
    process.exit(0);
  })
  .catch((err) => {
    console.error('✖', err instanceof Error ? err.message : err);
    process.exit(1);
  });
