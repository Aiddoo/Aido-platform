import { isStrictAncestor } from './dependency-scope.mjs';

export async function resolvePushBases({ github, context }, cwd) {
  const { owner, repo: repository } = context.repo;
  const target = { owner, repo: repository, per_page: 100 };
  const { data } = await github.rest.actions.listWorkflowRuns({
    ...target,
    workflow_id: 'ci.yml',
    branch: 'main',
    status: 'success',
  });

  const candidates = data.workflow_runs
    .filter(
      (run) =>
        run.head_repository?.full_name === `${owner}/${repository}` &&
        run.head_branch === 'main' &&
        run.conclusion === 'success' &&
        run.run_number < context.runNumber &&
        (run.event === 'push' || run.event === 'workflow_dispatch'),
    )
    .toSorted((a, b) => b.run_number - a.run_number);
  const bases = { verified: '', published: '' };
  for (const run of candidates) {
    if (!isStrictAncestor(run.head_sha, context.sha, cwd)) {
      continue;
    }
    if (!bases.verified && run.event === 'push') {
      bases.verified = run.head_sha;
    }
    if (!bases.published) {
      const jobs = await github.paginate(github.rest.actions.listJobsForWorkflowRun, {
        ...target,
        run_id: run.id,
      });
      if (jobs.some((job) => job.name === 'Build & Push Image' && job.conclusion === 'success')) {
        bases.published = run.head_sha;
      }
    }
    if (bases.verified && bases.published) {
      break;
    }
  }
  return bases;
}
