// Local fixture site: a job posting (JSON-LD) and a Greenhouse-style application form.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const jobText = fs.readFileSync(path.join(here, 'job1.txt'), 'utf8');

export function startFixtureServer() {
  const submissions = [];
  const server = http.createServer((req, res) => {
    const base = `http://${req.headers.host}`;
    if (req.url === '/job') {
      const ld = { '@context': 'https://schema.org', '@type': 'JobPosting', title: 'Junior Full Stack Engineer', hiringOrganization: { name: 'Acme Payments' }, datePosted: '2026-12-01', validThrough: '2027-01-31', jobLocationType: 'TELECOMMUTE', applicantLocationRequirements: [{ '@type': 'Country', name: 'Worldwide' }], description: jobText.split('\n').map((l) => `<p>${l}</p>`).join('') };
      res.end(`<!doctype html><html><head><title>Job</title><script type="application/ld+json">${JSON.stringify(ld)}</script></head><body><main><h1>Junior Full Stack Engineer</h1><a href="/apply">Apply for this job</a></main></body></html>`);
    } else if (req.url === '/blocked') {
      res.writeHead(403); res.end('<html><body>Access denied – are you a robot?</body></html>');
    } else if (req.url === '/apply') {
      res.end(`<!doctype html><html><body><h1>Apply: Junior Full Stack Engineer</h1>
<form id="f" method="post" action="/submit" enctype="multipart/form-data">
 <div class="field"><label for="fn">First Name *</label><input id="fn" name="first_name" required></div>
 <div class="field"><label for="ln">Last Name *</label><input id="ln" name="last_name" required></div>
 <div class="field"><label for="em">Email *</label><input id="em" name="email" type="email" required></div>
 <div class="field"><label for="ph">Phone</label><input id="ph" name="phone" type="tel"></div>
 <div class="field"><label for="cv">Resume/CV *</label><input id="cv" name="resume" type="file" required></div>
 <div class="field"><label for="cl">Cover Letter</label><input id="cl" name="cover_letter" type="file"></div>
 <div class="field"><label for="li">LinkedIn Profile</label><input id="li" name="linkedin"></div>
 <div class="field"><label for="gh">GitHub</label><input id="gh" name="github"></div>
 <div class="field"><label for="why">Why do you want to work at Acme? *</label><textarea id="why" name="why" required></textarea></div>
 <div class="field"><label for="sp">Will you now or in the future require visa sponsorship?</label><select id="sp" name="sponsor"><option value="">Select…</option><option value="y">Yes</option><option value="n">No</option></select></div>
 <div class="field"><label for="g">Gender</label><select id="g" name="gender"><option value="">Select…</option><option>Female</option><option>Male</option><option>Decline to self identify</option></select></div>
 <fieldset><legend>Preferred working arrangement</legend><label><input type="radio" name="arr" value="remote"> Remote</label><label><input type="radio" name="arr" value="office"> Office</label></fieldset>
 <div class="field"><label><input type="checkbox" name="consent" value="1"> I agree to the privacy policy</label></div>
 <button type="submit">Submit Application</button>
</form></body></html>`);
    } else if (req.url === '/submit' && req.method === 'POST') {
      let body = '';
      req.on('data', (c) => { body += c; });
      req.on('end', () => { submissions.push(body); res.end('<html><body><h1>Thank you for applying!</h1><p>Your application has been received.</p></body></html>'); });
    } else if (req.url === '/captcha') {
      res.end('<html><body><form><label>Email <input type="email" name="email"></label><p>Please verify you are human</p><iframe src="about:blank" title="recaptcha"></iframe><button>Submit</button></form></body></html>');
    } else { res.writeHead(404); res.end('nf'); }
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve({ server, submissions, url: `http://127.0.0.1:${server.address().port}` })));
}
