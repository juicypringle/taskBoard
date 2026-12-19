// Fills the app with sample tasks for trying things out. Stop the server first, then restart it.
//   npm run seed             add the samples (or reset them to how they started)
//   npm run seed -- --clear  remove them
// Sample files are named sample-01.json and so on, so real tasks are never touched.
import { deleteTask, loadTasks, putTask } from './store.js';

const ago = (hours) => new Date(Date.now() - hours * 3_600_000).toISOString();
const jira = (number) => `https://jira.example.com/browse/CIV-${number}`;
const plan = (number) => `https://ops.example.com/plans/${number}`;
const wiki = (number, title) => `https://wiki.example.com/spaces/CIV/pages/${number}/${title.replaceAll(' ', '+')}`;

// Each entry lists only what differs from a plain, unclaimed, medium-priority task.
// comments: [name, hours ago, text, replies, reactions], where replies can have replies
// past: [event, name, hours ago], only where the usual claimed > approved > completed isn't enough
const samples = [
  { name: 'Rotate the payment API keys', project: 'PIZZAMAN', priority: 'high', createdBy: 'Maya', age: 5, past: [['claimed', 'Ana', 4], ['unclaimed', 'Ana', 3]], needsApproval: true, jira: jira(142), plan: plan(88),
    resources: [wiki(1201, 'Key rotation runbook'), wiki(1202, 'Payment service contacts')],
    html: `<p>The current keys expire at the <b>end of the month</b>. Steps:</p><ol><li>Generate new keys and update the vault entries</li><li>Redeploy the payment service</li><li>Confirm that the old keys are <i>rejected</i></li></ol><p>Let support know an hour before, using the <a href="${wiki(1202, 'Payment service contacts')}">contact list</a>.</p>`,
    comments: [['Sam', 4, 'Do we need a maintenance window for this?', [['Maya', 3, 'No, both sets of keys work during the switch.', [['Sam', 2, 'Great, thanks.', [], { '👍': ['Maya'] }]], { '🎉': ['Sam', 'Ana'] }]]], ['Ana', 1, 'Support would like this done before noon.']] },
  { name: 'Order replacement badge readers', project: 'PIZZAOVEN', priority: 'low', createdBy: 'Ana', age: 70, approved: ['Maya', 10], description: 'Two readers on the second floor no longer recognise new badges.' },
  { name: 'Write onboarding notes for new starters', project: 'PIZZATOAST', createdBy: 'Sam', age: 30, claimedBy: 'Ana', resources: [wiki(1310, 'Onboarding checklist')],
    description: 'Cover accounts, access requests and who to ask for what.' },
  { name: 'Investigate slow report exports when a customer has more than ten thousand rows', project: 'PIZZASLICE', priority: 'high', createdBy: 'Sam', age: 12, jira: jira(157),
    description: 'Exports time out after 60 seconds for the three largest customers.' },
  { name: 'Upgrade the staging database', project: 'PIZZASTONE', priority: 'high', createdBy: 'Maya', age: 50, past: [['claimed', 'Ana', 44], ['claimed', 'Sam', 30]], status: 'in-progress', claimedBy: 'Sam', jira: jira(131), plan: plan(81), approved: ['Ana', 6, jira(133)],
    html: '<p>Move staging to the new major version, then:</p><ul><li>Run the <b>full</b> regression suite</li><li>Compare query times with last week</li></ul>',
    comments: [['Sam', 5, '<p><b>Backup is done.</b> Next:</p><ul><li>Upgrade the replica</li><li>Switch over</li></ul>', []]] },
  { name: 'Fix timezone shown on invoices', project: 'PIZZAMAN', createdBy: 'Ana', age: 28, status: 'in-progress', claimedBy: 'Maya', approved: ['Sam', 25], jira: jira(149),
    description: 'Invoices show UTC instead of the customer’s local time.' },
  { name: 'Clean up unused feature flags', project: 'PIZZABOX', priority: 'low', createdBy: 'Ana', age: 90, status: 'in-progress', claimedBy: 'Ana', approved: ['Maya', 15], description: 'Remove flags that have been fully on for more than three months.' },
  { name: 'Migrate file storage to the new region', project: 'PIZZASTONE', priority: 'high', createdBy: 'Sam', age: 120, status: 'on-hold', claimedBy: 'Maya', approved: ['Sam', 80], plan: plan(76), resources: [wiki(1188, 'Region migration plan')],
    description: 'Paused until the network team finishes the new connection.',
    comments: [['Maya', 40, 'Network team expects to finish next week.', [['Sam', 38, 'I’ll check in with them on Monday.']]]] },
  { name: 'Refresh the help centre screenshots', project: 'PIZZATOAST', priority: 'low', createdBy: 'Maya', age: 75, status: 'on-hold', claimedBy: 'Sam', approved: ['Ana', 30], description: 'Waiting for the new navigation to ship.' },
  { name: 'Open firewall access for the reporting vendor', project: 'PIZZAGUARD', priority: 'high', createdBy: 'Ana', age: 26, needsApproval: true, jira: jira(160), plan: plan(90), resources: [wiki(1255, 'Vendor access policy')],
    description: 'Needs sign-off from the security board before any change is made.',
    comments: [['Sam', 20, 'Submitted to the board, they meet on Thursday.', []]] },
  { name: 'Renew the analytics contract', project: 'PIZZASLICE', createdBy: 'Maya', age: 45, status: 'needs-approval', claimedBy: 'Ana', needsApproval: true, description: 'Finance has the quote and needs to approve the new price.' },
  { name: 'Patch the login servers', project: 'PIZZAGUARD', priority: 'high', description: 'Apply the latest security updates, one server at a time.', createdBy: 'Sam', age: 100, status: 'completed', claimedBy: 'Maya', done: 20, jira: jira(125), plan: plan(72), approved: ['Sam', 48, wiki(1177, 'Security board decisions')] },
  { name: 'Add a dark mode to the status page', project: 'PIZZABOX', description: 'Follow the visitor’s system setting.', createdBy: 'Ana', age: 140, status: 'completed', claimedBy: 'Sam', done: 60, jira: jira(118),
    comments: [['Ana', 59, 'Looks great!', [], { '❤️': ['Sam', 'Maya'] }]] },
  { name: 'Archive last year’s meeting notes', project: 'PIZZATOAST', priority: 'low', description: 'Move them to the archive folder and keep the links working.', createdBy: 'Maya', age: 160, status: 'completed', claimedBy: 'Ana', done: 110 },
];

const plain = (html) => html.replace(/<\/(p|li)>/g, '\n').replace(/<[^>]+>/g, '').trim();
const isSample = ({ id }) => id.startsWith('sample-');
for (const task of (await loadTasks()).filter(isSample)) await deleteTask(task.id);

if (process.argv.includes('--clear')) {
  console.log('Removed the sample tasks.');
} else {
  for (const [index, { age, done, approved, past, html = '', comments = [], ...given }] of samples.entries()) {
    const id = `sample-${String(index + 1).padStart(2, '0')}`;
    let count = 0;
    const events = [...(past ?? (given.claimedBy ? [['claimed', given.claimedBy, age * 0.8]] : []))];
    if (['in-progress', 'on-hold', 'completed'].includes(given.status)) events.push(['started', given.claimedBy, age * 0.5]);
    if (given.status === 'on-hold') events.push(['held', given.claimedBy, age * 0.3]);
    if (approved) events.push(['approved', ...approved]);
    if (done) events.push(['completed', given.claimedBy, done]);
    const toComments = ([by, hours, text, answers = [], reactions = {}], parentId = null) => {
      const comment = { id: `${id}-c${++count}`, parentId, by, text: plain(text), html: text.startsWith('<') ? text : '', createdAt: ago(hours), reactions };
      return [comment, ...answers.flatMap((answer) => toComments(answer, comment.id))];
    };
    await putTask({
      id,
      description: plain(html),
      descriptionHtml: html,
      priority: 'medium', jira: '', plan: '', resources: [], status: 'todo', claimedBy: '',
      needsApproval: Boolean(approved),
      ...given,
      comments: comments.flatMap((entry) => toComments(entry)),
      approval: approved ? { by: approved[0], at: ago(approved[1]), source: approved[2] ?? '' } : null,
      history: events.sort((a, b) => b[2] - a[2]).map(([type, by, hours]) => ({ type, by, at: ago(hours) })),
      createdAt: ago(age),
      completedAt: done ? ago(done) : null,
      version: 1,
    });
  }
  console.log(`Added ${samples.length} sample tasks. Restart the server to see them.`);
}
