import { readFile, writeFile, mkdir } from 'node:fs/promises';

const token = process.env.GITHUB_TOKEN;
if (!token) {
  console.log('No GITHUB_TOKEN, skipping fetch. Cards will use sample data.');
  process.exit(0);
}
const config = JSON.parse(await readFile(new URL('./config.json', import.meta.url)));

async function gql(query, variables) {
  const res = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: { Authorization: `bearer ${token}` },
    body: JSON.stringify({ query, variables }),
  });
  const json = await res.json();
  if (!res.ok || json.errors) throw new Error(JSON.stringify(json.errors ?? json));
  return json.data.user;
}

const login = config.username;
const user = await gql(`query($login:String!){ user(login:$login){
  followers{totalCount} pullRequests{totalCount} issues{totalCount}
  contributionsCollection{ totalCommitContributions
    contributionCalendar{ totalContributions weeks{ contributionDays{ date contributionCount contributionLevel weekday } } } }
}}`, { login });

let after = null, repos = 0, stars = 0;
const languages = {};
do {
  const { repositories: page } = await gql(`query($login:String!,$after:String){ user(login:$login){
    repositories(first:100, after:$after, ownerAffiliations:OWNER, isFork:false, privacy:PUBLIC){
      totalCount pageInfo{hasNextPage endCursor}
      nodes{ stargazerCount languages(first:20){ edges{ size node{name color} } } } }
  }}`, { login, after });
  repos = page.totalCount;
  for (const repo of page.nodes) {
    stars += repo.stargazerCount;
    for (const { size, node } of repo.languages.edges) {
      languages[node.name] ??= { name: node.name, color: node.color, size: 0 };
      languages[node.name].size += size;
    }
  }
  after = page.pageInfo.hasNextPage ? page.pageInfo.endCursor : null;
} while (after);

const levels = ['NONE', 'FIRST_QUARTILE', 'SECOND_QUARTILE', 'THIRD_QUARTILE', 'FOURTH_QUARTILE'];
const cc = user.contributionsCollection;
const data = {
  commits: cc.totalCommitContributions,
  prs: user.pullRequests.totalCount,
  issues: user.issues.totalCount,
  stars, repos,
  followers: user.followers.totalCount,
  total: cc.contributionCalendar.totalContributions,
  weeks: cc.contributionCalendar.weeks.map(w => w.contributionDays.map(d => ({
    date: d.date, count: d.contributionCount, level: levels.indexOf(d.contributionLevel), weekday: d.weekday,
  }))),
  languages: Object.values(languages).sort((a, b) => b.size - a.size),
};
await mkdir(new URL('./data/', import.meta.url), { recursive: true });
await writeFile(new URL('./data/github.json', import.meta.url), JSON.stringify(data));
console.log(`Saved: ${data.total} contributions, ${repos} repos, ${stars} stars.`);
