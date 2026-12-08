// Skills knowledge base: canonical names, aliases, categories and related skills
// (used for transferable-skill reasoning, never to claim a skill the user does not have).
// Covers many professions, not only software.
const S = (name, category, aliases = [], related = []) => ({ name, category, aliases, related });

export const SKILLS = [
  // Frontend
  S('HTML', 'Frontend', ['html5']),
  S('CSS', 'Frontend', ['css3', 'scss', 'sass', 'less']),
  S('JavaScript', 'Frontend', ['js', 'es6', 'ecmascript', 'vanilla js'], ['TypeScript']),
  S('TypeScript', 'Frontend', ['ts'], ['JavaScript']),
  S('React', 'Frontend', ['react.js', 'reactjs', 'react js', 'react hooks'], ['Next.js', 'Vue', 'Angular', 'React Native']),
  S('Next.js', 'Frontend', ['nextjs', 'next js'], ['React']),
  S('Redux', 'Frontend', ['redux toolkit', 'rtk'], ['React']),
  S('Vue', 'Frontend', ['vue.js', 'vuejs', 'nuxt'], ['React']),
  S('Angular', 'Frontend', ['angularjs', 'angular.js'], ['React']),
  S('Svelte', 'Frontend', ['sveltekit'], ['React']),
  S('Ant Design', 'Frontend', ['antd', 'ant-design'], ['Material UI', 'Tailwind CSS']),
  S('Tailwind CSS', 'Frontend', ['tailwind', 'tailwindcss'], ['CSS', 'Bootstrap']),
  S('Bootstrap', 'Frontend', [], ['Tailwind CSS', 'CSS']),
  S('Material UI', 'Frontend', ['mui', 'material-ui'], ['Ant Design']),
  S('Responsive Design', 'Frontend', ['responsive web design', 'mobile-first'], ['CSS']),
  S('Vite', 'Frontend', [], ['Webpack']),
  S('Webpack', 'Frontend', [], ['Vite']),
  // Backend
  S('Node.js', 'Backend', ['node', 'nodejs', 'node js'], ['Express', 'NestJS', 'Deno']),
  S('Express', 'Backend', ['express.js', 'expressjs'], ['Node.js', 'NestJS']),
  S('NestJS', 'Backend', ['nest.js'], ['Node.js', 'Express']),
  S('REST APIs', 'Backend', ['rest', 'restful', 'rest api', 'restful apis', 'restful api', 'api development', 'web apis'], ['GraphQL', 'API Testing']),
  S('GraphQL', 'Backend', ['apollo'], ['REST APIs']),
  S('Python', 'Backend', [], ['JavaScript']),
  S('Django', 'Backend', [], ['Python']),
  S('Flask', 'Backend', [], ['Python']),
  S('FastAPI', 'Backend', [], ['Python']),
  S('Java', 'Backend', [], ['Kotlin']),
  S('Spring Boot', 'Backend', ['spring'], ['Java']),
  S('C#', 'Backend', ['c sharp', '.net', 'dotnet', 'asp.net'], ['Java']),
  S('PHP', 'Backend', ['laravel'], []),
  S('Go', 'Backend', ['golang'], []),
  S('Ruby', 'Backend', ['ruby on rails', 'rails'], []),
  S('Microservices', 'Backend', ['microservice architecture'], ['REST APIs']),
  S('WebSockets', 'Backend', ['socket.io', 'websocket'], ['Node.js']),
  // Databases
  S('MySQL', 'Databases', ['mariadb'], ['PostgreSQL', 'SQL']),
  S('PostgreSQL', 'Databases', ['postgres', 'psql'], ['MySQL', 'SQL']),
  S('SQL', 'Databases', ['relational databases', 'rdbms', 't-sql', 'pl/sql'], ['MySQL', 'PostgreSQL']),
  S('MongoDB', 'Databases', ['mongo', 'mongoose'], ['NoSQL', 'Firebase / Firestore']),
  S('Firebase / Firestore', 'Databases', ['firebase', 'firestore', 'cloud firestore', 'firebase auth'], ['MongoDB', 'NoSQL']),
  S('NoSQL', 'Databases', ['nosql databases'], ['MongoDB', 'Firebase / Firestore']),
  S('Redis', 'Databases', [], []),
  S('SQL Server', 'Databases', ['mssql', 'microsoft sql server'], ['SQL', 'MySQL']),
  S('Oracle Database', 'Databases', ['oracle db'], ['SQL']),
  // Mobile
  S('Flutter', 'Mobile Development', [], ['Dart', 'React Native']),
  S('Dart', 'Mobile Development', [], ['Flutter']),
  S('Capacitor', 'Mobile Development', ['ionic capacitor', 'ionic'], ['Cordova']),
  S('Android', 'Mobile Development', ['android development'], ['Kotlin', 'Capacitor']),
  S('React Native', 'Mobile Development', [], ['React', 'Flutter']),
  S('Kotlin', 'Mobile Development', [], ['Java', 'Android']),
  S('Swift', 'Mobile Development', ['ios development'], []),
  // QA
  S('Manual Testing', 'Quality Assurance', ['manual qa', 'exploratory testing'], ['Functional Testing']),
  S('Functional Testing', 'Quality Assurance', ['black-box testing', 'black box testing', 'system testing'], ['Manual Testing']),
  S('API Testing', 'Quality Assurance', ['api test', 'testing apis', 'rest api testing'], ['Postman', 'REST APIs']),
  S('Regression Testing', 'Quality Assurance', ['regression'], ['Functional Testing']),
  S('Test Case Development', 'Quality Assurance', ['test cases', 'test case design', 'test case writing', 'test scenarios', 'test plans', 'test planning', 'test documentation'], []),
  S('Defect Reporting', 'Quality Assurance', ['bug reporting', 'bug tracking', 'defect tracking', 'defect management', 'issue tracking'], ['Jira']),
  S('Postman', 'Quality Assurance', ['newman'], ['API Testing']),
  S('Playwright', 'Quality Assurance', [], ['Cypress', 'Selenium', 'Test Automation']),
  S('Test Automation', 'Quality Assurance', ['automated testing', 'automation testing', 'qa automation', 'test automation frameworks', 'ui automation', 'e2e testing', 'end-to-end testing'], ['Playwright']),
  S('Cypress', 'Quality Assurance', [], ['Playwright']),
  S('Selenium', 'Quality Assurance', ['webdriver', 'selenium webdriver'], ['Playwright']),
  S('Jest', 'Quality Assurance', [], ['Unit Testing']),
  S('Unit Testing', 'Quality Assurance', ['unit tests', 'mocha', 'vitest', 'junit', 'pytest'], ['Test Automation']),
  S('Performance Testing', 'Quality Assurance', ['load testing', 'stress testing', 'jmeter', 'k6', 'gatling'], []),
  S('OWASP Security Testing', 'Quality Assurance', ['owasp', 'owasp top 10', 'security testing', 'zap', 'owasp zap', 'burp suite', 'penetration testing', 'vulnerability assessment'], ['Cybersecurity']),
  S('Software Validation', 'Quality Assurance', ['validation testing', 'uat', 'user acceptance testing', 'acceptance testing'], ['Functional Testing']),
  S('SDLC / STLC', 'Quality Assurance', ['sdlc', 'stlc', 'software development life cycle', 'software testing life cycle'], ['Agile']),
  S('ISTQB', 'Quality Assurance', ['istqb certification'], []),
  // DevOps / Cloud
  S('Git', 'Other', ['version control', 'git version control'], ['GitHub']),
  S('GitHub', 'Other', ['github actions'], ['Git', 'CI/CD']),
  S('GitLab', 'DevOps', [], ['Git']),
  S('CI/CD', 'DevOps', ['continuous integration', 'continuous delivery', 'continuous deployment', 'jenkins', 'pipelines'], ['GitHub']),
  S('Docker', 'DevOps', ['containers', 'containerization'], []),
  S('Kubernetes', 'DevOps', ['k8s'], ['Docker']),
  S('Linux', 'DevOps', ['unix', 'bash', 'shell scripting'], []),
  S('AWS', 'DevOps', ['amazon web services', 'ec2', 's3', 'lambda'], []),
  S('Azure', 'DevOps', ['microsoft azure'], []),
  S('GCP', 'DevOps', ['google cloud', 'google cloud platform'], ['Firebase / Firestore']),
  S('Terraform', 'DevOps', ['infrastructure as code', 'iac'], []),
  S('Monitoring', 'DevOps', ['grafana', 'prometheus', 'observability', 'logging'], []),
  // Other
  S('UI/UX Design', 'Other', ['ui design', 'ux design', 'ui/ux', 'user interface design', 'user experience', 'figma', 'wireframing', 'prototyping'], []),
  S('Agile', 'Other', ['scrum', 'kanban', 'agile development', 'agile methodologies', 'sprint'], ['Jira']),
  S('Jira', 'Other', ['confluence', 'atlassian'], ['Defect Reporting']),
  S('Communication', 'Soft Skills', ['communication skills', 'written and verbal communication', 'verbal communication'], []),
  S('Teamwork', 'Soft Skills', ['collaboration', 'team player', 'cross-functional'], []),
  S('Problem Solving', 'Soft Skills', ['problem-solving', 'analytical skills', 'troubleshooting'], []),
  S('Customer Support', 'Other', ['technical support', 'customer service', 'helpdesk', 'help desk', 'ticketing'], []),
  S('Cybersecurity', 'Other', ['information security', 'infosec', 'security'], ['OWASP Security Testing']),
  S('Payments / Fintech', 'Domain', ['payments', 'payment systems', 'fintech', 'digital payments', 'card payments', 'mobile money', 'banking', 'financial services', 'payment gateway', 'iso 8583'], []),
  S('Machine Learning', 'Other', ['ml', 'deep learning', 'ai/ml', 'tensorflow', 'pytorch'], ['Python']),
  S('Data Analysis', 'Data & Analytics', ['data analytics', 'analysing data', 'analyzing data'], ['SQL', 'Microsoft Excel']),
  // ---- Data & analytics / office
  S('Microsoft Excel', 'Office & Productivity', ['excel', 'ms excel', 'spreadsheets', 'advanced excel', 'pivot tables', 'vlookup'], ['Google Sheets', 'Data Analysis']),
  S('Google Sheets', 'Office & Productivity', [], ['Microsoft Excel']),
  S('Microsoft Word', 'Office & Productivity', ['ms word'], ['Google Docs']),
  S('Microsoft PowerPoint', 'Office & Productivity', ['powerpoint', 'ms powerpoint'], ['Presentation Skills']),
  S('Microsoft Office', 'Office & Productivity', ['ms office', 'office 365', 'microsoft 365'], ['Microsoft Excel', 'Microsoft Word']),
  S('Google Docs', 'Office & Productivity', ['google workspace', 'g suite'], ['Microsoft Word']),
  S('Power BI', 'Data & Analytics', ['powerbi', 'power-bi'], ['Tableau', 'Microsoft Excel']),
  S('Tableau', 'Data & Analytics', [], ['Power BI']),
  S('R', 'Data & Analytics', ['r programming', 'rstudio'], ['Python', 'SPSS']),
  S('SPSS', 'Data & Analytics', ['ibm spss'], ['Stata', 'R']),
  S('Stata', 'Data & Analytics', [], ['SPSS']),
  S('Statistics', 'Data & Analytics', ['statistical analysis', 'biostatistics'], ['Data Analysis']),
  // ---- Accounting & finance
  S('Financial Reporting', 'Accounting & Finance', ['financial statements', 'financial statement preparation', 'management accounts'], ['IFRS', 'GAAP']),
  S('IFRS', 'Accounting & Finance', ['international financial reporting standards'], ['GAAP', 'Financial Reporting']),
  S('GAAP', 'Accounting & Finance', ['us gaap', 'generally accepted accounting principles'], ['IFRS']),
  S('Bookkeeping', 'Accounting & Finance', ['book keeping', 'general ledger', 'journal entries', 'ledger'], ['Accounts Payable', 'Accounts Receivable']),
  S('Accounts Payable', 'Accounting & Finance', ['ap'], ['Bookkeeping', 'Accounts Receivable']),
  S('Accounts Receivable', 'Accounting & Finance', ['ar'], ['Bookkeeping', 'Accounts Payable']),
  S('Auditing', 'Accounting & Finance', ['audit', 'internal audit', 'external audit', 'statutory audit'], ['Internal Controls']),
  S('Internal Controls', 'Accounting & Finance', ['internal control', 'sox', 'risk and control'], ['Auditing']),
  S('Taxation', 'Accounting & Finance', ['tax', 'tax compliance', 'tax returns', 'vat', 'corporate tax'], ['Financial Reporting']),
  S('Payroll', 'Accounting & Finance', ['payroll processing'], ['Bookkeeping']),
  S('Budgeting', 'Accounting & Finance', ['budget preparation', 'forecasting', 'financial planning', 'fp&a'], ['Financial Analysis']),
  S('Financial Analysis', 'Accounting & Finance', ['financial modelling', 'financial modeling', 'variance analysis'], ['Budgeting', 'Microsoft Excel']),
  S('Reconciliation', 'Accounting & Finance', ['bank reconciliation', 'account reconciliation', 'reconciliations'], ['Bookkeeping']),
  S('QuickBooks', 'Accounting & Finance', ['quickbooks online', 'qbo'], ['Xero', 'Peachtree / Sage']),
  S('Xero', 'Accounting & Finance', [], ['QuickBooks']),
  S('Peachtree / Sage', 'Accounting & Finance', ['peachtree', 'sage 50', 'sage'], ['QuickBooks']),
  S('SAP', 'Accounting & Finance', ['sap fico', 'sap erp', 'sap s/4hana'], ['ERP Systems']),
  S('ERP Systems', 'Accounting & Finance', ['erp', 'oracle erp', 'odoo', 'microsoft dynamics'], ['SAP']),
  S('ACCA', 'Accounting & Finance', [], ['CPA']),
  S('CPA', 'Accounting & Finance', ['certified public accountant'], ['ACCA']),
  // ---- Healthcare
  S('Patient Care', 'Healthcare', ['patient management', 'bedside care', 'direct patient care'], ['Clinical Assessment']),
  S('Clinical Assessment', 'Healthcare', ['patient assessment', 'history taking', 'physical examination', 'diagnosis'], ['Patient Care']),
  S('Electronic Health Records', 'Healthcare', ['ehr', 'emr', 'electronic medical records', 'epic', 'cerner'], ['Medical Documentation']),
  S('Medical Documentation', 'Healthcare', ['clinical documentation', 'medical records', 'charting'], ['Electronic Health Records']),
  S('BLS', 'Healthcare', ['basic life support', 'cpr'], ['ACLS']),
  S('ACLS', 'Healthcare', ['advanced cardiac life support'], ['BLS']),
  S('Infection Control', 'Healthcare', ['infection prevention', 'ipc'], ['Patient Care']),
  S('Pharmacology', 'Healthcare', ['medication administration', 'drug dispensing', 'dispensing'], ['Patient Care']),
  S('Public Health', 'Healthcare', ['community health', 'epidemiology', 'health promotion'], ['Statistics']),
  S('Laboratory Techniques', 'Healthcare', ['lab techniques', 'clinical laboratory', 'specimen collection', 'phlebotomy'], []),
  S('Emergency Care', 'Healthcare', ['emergency medicine', 'triage', 'first aid'], ['BLS']),
  S('Maternal and Child Health', 'Healthcare', ['mch', 'antenatal care', 'midwifery', 'pediatrics', 'paediatrics'], ['Patient Care']),
  S('Nursing', 'Healthcare', ['nursing care', 'registered nurse'], ['Patient Care']),
  S('Telemedicine', 'Healthcare', ['telehealth'], ['Patient Care']),
  // ---- Design & creative
  S('Figma', 'Design', [], ['Adobe XD', 'Sketch']),
  S('Adobe XD', 'Design', ['xd'], ['Figma']),
  S('Sketch', 'Design', [], ['Figma']),
  S('Adobe Photoshop', 'Design', ['photoshop'], ['Adobe Illustrator']),
  S('Adobe Illustrator', 'Design', ['illustrator'], ['Adobe Photoshop']),
  S('Adobe InDesign', 'Design', ['indesign'], ['Adobe Illustrator']),
  S('Canva', 'Design', [], ['Adobe Photoshop']),
  S('Graphic Design', 'Design', ['visual design'], ['Adobe Illustrator', 'Branding']),
  S('Branding', 'Design', ['brand identity', 'brand design', 'logo design'], ['Graphic Design']),
  S('Typography', 'Design', [], ['Graphic Design']),
  S('Wireframing', 'Design', ['prototyping', 'wireframes', 'prototypes'], ['Figma', 'UI/UX Design']),
  S('User Research', 'Design', ['ux research', 'usability testing', 'user interviews'], ['UI/UX Design']),
  S('Motion Graphics', 'Design', ['after effects', 'animation'], ['Video Editing']),
  S('Video Editing', 'Design', ['premiere pro', 'adobe premiere', 'final cut'], ['Motion Graphics']),
  // ---- Marketing, sales & communications
  S('Digital Marketing', 'Marketing', ['online marketing'], ['Social Media Marketing', 'SEO']),
  S('Social Media Marketing', 'Marketing', ['social media management'], ['Content Creation']),
  S('SEO', 'Marketing', ['search engine optimization', 'search engine optimisation'], ['Google Analytics', 'Content Writing']),
  S('Google Analytics', 'Marketing', ['ga4'], ['SEO']),
  S('Google Ads', 'Marketing', ['ppc', 'sem', 'paid search'], ['Digital Marketing']),
  S('Email Marketing', 'Marketing', ['mailchimp', 'hubspot email'], ['Digital Marketing']),
  S('Content Writing', 'Marketing', ['copywriting', 'content creation', 'blog writing', 'technical writing'], ['SEO']),
  S('Market Research', 'Marketing', ['competitor analysis', 'customer research'], ['Data Analysis']),
  S('CRM', 'Sales', ['salesforce', 'hubspot', 'zoho crm', 'crm software'], ['Sales']),
  S('Sales', 'Sales', ['business development', 'lead generation', 'b2b sales', 'account management', 'cold calling'], ['Negotiation', 'CRM']),
  S('Negotiation', 'Professional Skills', ['negotiating'], ['Sales']),
  S('Public Relations', 'Marketing', ['pr', 'media relations', 'press releases'], ['Content Writing']),
  // ---- Business, operations, HR, admin
  S('Project Management', 'Business & Management', ['project coordination', 'pmp', 'prince2', 'project planning'], ['Agile', 'Scrum']),
  S('Operations Management', 'Business & Management', ['operations management', 'process improvement'], ['Project Management']),
  S('Supply Chain Management', 'Business & Management', ['supply chain', 'logistics', 'procurement', 'inventory management', 'purchasing'], ['Operations Management']),
  S('Business Analysis', 'Business & Management', ['requirements gathering', 'business requirements'], ['Data Analysis']),
  S('Recruitment', 'Human Resources', ['recruiting', 'talent acquisition', 'sourcing candidates', 'interviewing candidates'], ['Onboarding']),
  S('Onboarding', 'Human Resources', ['employee onboarding'], ['Recruitment']),
  S('Employee Relations', 'Human Resources', ['labour law', 'labor law', 'hr policies'], ['Recruitment']),
  S('Administrative Support', 'Business & Management', ['office administration', 'data entry', 'clerical'], ['Microsoft Office']),
  S('Grant Writing', 'Business & Management', ['proposal writing', 'donor reporting'], ['Content Writing']),
  S('Monitoring and Evaluation', 'Business & Management', ['m&e', 'monitoring & evaluation', 'mel'], ['Data Analysis']),
  // ---- Education, engineering, legal
  S('Teaching', 'Education', ['classroom teaching', 'lesson planning', 'curriculum development', 'tutoring'], ['Training Delivery']),
  S('Training Delivery', 'Education', ['training delivery', 'facilitation', 'workshop facilitation', 'training of trainers'], ['Teaching']),
  S('AutoCAD', 'Engineering', ['autocad civil 3d'], ['Revit', 'SolidWorks']),
  S('Revit', 'Engineering', [], ['AutoCAD']),
  S('SolidWorks', 'Engineering', [], ['AutoCAD']),
  S('MATLAB', 'Engineering', [], ['Python']),
  S('Structural Analysis', 'Engineering', ['etabs', 'sap2000', 'structural design'], ['AutoCAD']),
  S('Site Supervision', 'Engineering', ['construction supervision', 'site management'], ['Project Management']),
  S('Electrical Systems', 'Engineering', ['electrical installation', 'plc', 'circuit design'], []),
  S('Legal Research', 'Legal', ['legal writing', 'contract drafting', 'contract review', 'litigation'], []),
  S('Compliance', 'Legal', ['regulatory compliance', 'kyc', 'aml', 'anti-money laundering'], ['Internal Controls']),
  // ---- Professional skills
  S('Leadership', 'Professional Skills', ['team leadership', 'people management', 'team lead'], ['Teamwork']),
  S('Time Management', 'Professional Skills', ['prioritisation', 'prioritization'], []),
  S('Presentation Skills', 'Professional Skills', ['public speaking', 'presentations'], ['Communication']),
  S('Attention to Detail', 'Professional Skills', ['detail-oriented', 'detail oriented'], []),
  S('Critical Thinking', 'Professional Skills', [], ['Problem Solving']),
];

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const norm = (s) => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();

const byName = new Map(SKILLS.map((s) => [norm(s.name), s]));
const aliasToName = new Map();
for (const s of SKILLS) {
  aliasToName.set(norm(s.name), s.name);
  for (const a of s.aliases) aliasToName.set(norm(a), s.name);
}
// Extra name variants that appear in the profile
aliasToName.set('firebase / firestore', 'Firebase / Firestore');
aliasToName.set('owasp security testing', 'OWASP Security Testing');
aliasToName.set('agile development', 'Agile');
aliasToName.set('git and github', 'Git');

export function canonicalSkill(name) {
  const n = norm(name);
  if (aliasToName.has(n)) return aliasToName.get(n);
  return String(name || '').trim();
}

export function skillInfo(name) {
  return byName.get(norm(canonicalSkill(name))) || null;
}

const patterns = SKILLS.map((s) => {
  const terms = [s.name, ...s.aliases].map((t) => {
    // word-ish boundaries that tolerate punctuation like "C#", ".NET", "Node.js"
    return `(?<![a-z0-9.])${esc(t.toLowerCase())}(?![a-z0-9]|\\.[a-z])`;
  });
  return { name: s.name, re: new RegExp(terms.join('|'), 'i') };
});

/** Find known skills mentioned in a block of text. `extra` = the user's own custom skill names to look for too. */
export function findSkillsInText(text, extra = []) {
  const t = String(text || '');
  const found = [];
  for (const raw of extra) {
    const name = String(raw || '').trim();
    if (name.length < 2 || aliasToName.has(norm(name))) continue;
    if (new RegExp(`(?<![a-z0-9])${esc(name.toLowerCase())}(?![a-z0-9])`, 'i').test(t)) found.push(name);
  }
  for (const p of patterns) {
    if (p.name === 'Go' && !/\b(golang|go developer|go programming|in go\b|go,|, go\b)/i.test(t)) continue;
    if (p.name === 'Cybersecurity' && !/(cyber ?security|information security|infosec)/i.test(t)) continue;
    if (p.name === 'Communication' && !/communication/i.test(t)) continue;
    if (p.name === 'R' && !/(\bR programming|\bin R\b|\bR,|, R\b|\bR\/|RStudio|\bR and\b)/.test(t)) continue;
    if ((p.name === 'Accounts Payable' || p.name === 'Accounts Receivable') && !/accounts (payable|receivable)|\bA[PR]\b/.test(t)) continue;
    if (p.name === 'Public Relations' && !/public relations|media relations|press release|\bPR\b/.test(t)) continue;
    if (p.re.test(t)) found.push(p.name);
  }
  return [...new Set(found)];
}

/** Flatten a profile's skill categories into canonical names (plus raw names). */
export function profileSkillSet(profile) {
  const set = new Set();
  for (const items of Object.values(profile.skills || {})) {
    for (const s of items || []) {
      set.add(canonicalSkill(s));
    }
  }
  return set;
}

export function relatedSkills(name) {
  const info = skillInfo(name);
  const rel = new Set(info?.related || []);
  for (const s of SKILLS) if (s.related.includes(canonicalSkill(name))) rel.add(s.name);
  return [...rel];
}

/** Skill categories that are a profession's core (used for suggestions in onboarding). */
export function suggestSkills(text, limit = 24) {
  const t = String(text || '').toLowerCase();
  const fields = [
    [/(software|computer|developer|programm|it\b|information tech|web|engineer.*software|data scien)/, ['Frontend', 'Backend', 'Databases', 'QA', 'Other']],
    [/(account|finance|audit|bank|tax|economics|bookkeep)/, ['Accounting & Finance', 'Office & Productivity', 'Data & Analytics']],
    [/(medic|nurs|health|clinic|pharm|doctor|physician|midwif|laborator|public health)/, ['Healthcare']],
    [/(design|graphic|ux|ui\b|creative|art|architect)/, ['Design']],
    [/(market|sales|communication|journalism|media|business development)/, ['Marketing', 'Sales']],
    [/(business|management|administration|operations|logistics|supply|procure|hr\b|human resource)/, ['Business & Management', 'Human Resources', 'Office & Productivity']],
    [/(teach|education|tutor|trainer|lecturer)/, ['Education']],
    [/(civil|mechanical|electrical|construction|engineering)/, ['Engineering']],
    [/(law|legal|compliance)/, ['Legal']],
    [/(data|statistic|analyst|research)/, ['Data & Analytics']],
  ];
  const cats = [...new Set(fields.filter(([rx]) => rx.test(t)).flatMap(([, c]) => c))];
  const out = [...findSkillsInText(text)];
  for (const cat of cats) for (const sk of SKILLS) if (sk.category === cat && !out.includes(sk.name)) out.push(sk.name);
  return out.slice(0, limit);
}

export const PROFESSIONAL_SKILLS = ['Communication', 'Teamwork', 'Problem Solving', 'Leadership', 'Time Management', 'Presentation Skills', 'Attention to Detail', 'Critical Thinking', 'Negotiation', 'Customer Support'];
