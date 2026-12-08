import { useEffect } from 'react';
import { Form, Input, Select, Row, Col, Button, InputNumber, Collapse, Alert, Image, Space } from 'antd';
import { fileUrl } from '../api/client.js';

const lines = (a) => (a || []).join('\n');
const toLines = (s) => String(s || '').split('\n').map((x) => x.replace(/^[•\-*]\s*/, '').trim()).filter(Boolean);

export default function JobReviewForm({ job, onSave, saving }) {
  const [form] = Form.useForm();
  const ex = job.extracted;
  useEffect(() => {
    form.setFieldsValue({
      ...ex, salaryText: ex.salary?.text, salaryMin: ex.salary?.min, salaryMax: ex.salary?.max, salaryCurrency: ex.salary?.currency, salaryPeriod: ex.salary?.period,
      responsibilities: lines(ex.responsibilities), essentialRequirements: lines(ex.essentialRequirements), preferredQualifications: lines(ex.preferredQualifications),
      eligibilityOverride: ex.eligibilityOverride || 'auto', locationRestrictions: ex.locationRestrictions || [], questions: lines((ex.applicationQuestions || []).map((q) => q.label)),
    });
  }, [job._id]); // eslint-disable-line react-hooks/exhaustive-deps

  const submit = (v) => {
    const prevQ = ex.applicationQuestions || [];
    onSave({
      title: v.title, company: v.company, companyDescription: v.companyDescription, location: v.location, workplaceType: v.workplaceType, remoteScope: v.remoteScope,
      locationRestrictions: v.locationRestrictions, eligibilityOverride: v.eligibilityOverride === 'auto' ? '' : v.eligibilityOverride, workAuthorization: v.workAuthorization, visaSponsorship: v.visaSponsorship,
      employmentType: v.employmentType, seniority: v.seniority, experienceYearsMin: v.experienceYearsMin ?? null, experienceRequirement: v.experienceRequirement,
      salary: { text: v.salaryText || '', min: v.salaryMin ?? null, max: v.salaryMax ?? null, currency: v.salaryCurrency || '', period: v.salaryPeriod || '' },
      requiredSkills: v.requiredSkills, preferredSkills: v.preferredSkills,
      responsibilities: toLines(v.responsibilities), essentialRequirements: toLines(v.essentialRequirements), preferredQualifications: toLines(v.preferredQualifications),
      educationRequirement: v.educationRequirement, applicationInstructions: v.applicationInstructions, applicationUrl: v.applicationUrl, applicationEmail: v.applicationEmail, deadline: v.deadline,
      applicationQuestions: toLines(v.questions).map((label) => prevQ.find((q) => q.label === label) || { label, required: false, type: 'textarea', options: [] }),
    });
  };

  return (
    <>
      {job.aiError && <Alert type="warning" showIcon style={{ marginBottom: 12 }} message="AI extraction was unavailable – rule-based extraction was used." description={job.aiError} />}
      <Alert type="info" showIcon style={{ marginBottom: 16 }} message={`Extracted from ${job.source} using ${job.extractionMethod === 'ai' || job.extractionMethod === 'ai-vision' ? 'AI' : job.extractionMethod === 'ocr' ? 'OCR + rules' : 'rules'}. Review and correct anything before analysis.`} />
      <Form form={form} layout="vertical" onFinish={submit}>
        <Row gutter={16}>
          <Col xs={24} md={12}><Form.Item name="title" label="Job title" rules={[{ required: true }]}><Input /></Form.Item></Col>
          <Col xs={24} md={12}><Form.Item name="company" label="Company"><Input /></Form.Item></Col>
          <Col xs={24} md={8}><Form.Item name="location" label="Location"><Input /></Form.Item></Col>
          <Col xs={12} md={4}><Form.Item name="workplaceType" label="Workplace"><Select options={['remote', 'hybrid', 'onsite', 'unknown'].map((v) => ({ value: v, label: v }))} /></Form.Item></Col>
          <Col xs={12} md={6}><Form.Item name="eligibilityOverride" label={`Open to applicants in ${ex.eligibilityCountry || 'your country'}?`} tooltip="Calculated from the location, remote scope and restrictions. Choose a value only if you know better.">
            <Select options={[{ value: 'auto', label: `Calculate (${{ yes: 'yes', likely: 'likely', no: 'no', unknown: 'not stated' }[ex.acceptsCountry] || 'not stated'})` }, { value: 'yes', label: 'Yes' }, { value: 'likely', label: 'Likely' }, { value: 'no', label: 'No / restricted' }, { value: 'unknown', label: 'Not stated' }]} />
          </Form.Item></Col>
          <Col xs={12} md={6}><Form.Item name="visaSponsorship" label="Visa sponsorship"><Select options={[{ value: 'yes', label: 'Offered' }, { value: 'no', label: 'Not offered' }, { value: 'unknown', label: 'Not stated' }]} /></Form.Item></Col>
          <Col xs={24} md={12}><Form.Item name="locationRestrictions" label="Location / timezone restrictions"><Select mode="tags" tokenSeparators={[',']} /></Form.Item></Col>
          <Col xs={24} md={12}><Form.Item name="workAuthorization" label="Work authorization requirement"><Input /></Form.Item></Col>
          <Col xs={24} md={8}><Form.Item name="salaryText" label="Salary (as written)"><Input /></Form.Item></Col>
          <Col xs={8} md={4}><Form.Item name="salaryMin" label="Min"><InputNumber style={{ width: '100%' }} /></Form.Item></Col>
          <Col xs={8} md={4}><Form.Item name="salaryMax" label="Max"><InputNumber style={{ width: '100%' }} /></Form.Item></Col>
          <Col xs={8} md={4}><Form.Item name="salaryCurrency" label="Currency"><Input placeholder="e.g. EUR" maxLength={4} /></Form.Item></Col>
          <Col xs={12} md={4}><Form.Item name="salaryPeriod" label="Per"><Select allowClear options={['year', 'month', 'hour'].map((v) => ({ value: v, label: v }))} /></Form.Item></Col>
          <Col xs={12} md={6}><Form.Item name="employmentType" label="Employment type"><Input /></Form.Item></Col>
          <Col xs={12} md={6}><Form.Item name="seniority" label="Seniority"><Select allowClear options={['Internship', 'Graduate', 'Entry-level', 'Junior', 'Mid-level', 'Senior', 'Lead/Principal'].map((v) => ({ value: v, label: v }))} /></Form.Item></Col>
          <Col xs={12} md={4}><Form.Item name="experienceYearsMin" label="Min. years"><InputNumber min={0} style={{ width: '100%' }} /></Form.Item></Col>
          <Col xs={24} md={8}><Form.Item name="experienceRequirement" label="Experience requirement"><Input /></Form.Item></Col>
          <Col xs={24} md={12}><Form.Item name="requiredSkills" label="Essential skills"><Select mode="tags" tokenSeparators={[',']} /></Form.Item></Col>
          <Col xs={24} md={12}><Form.Item name="preferredSkills" label="Preferred skills"><Select mode="tags" tokenSeparators={[',']} /></Form.Item></Col>
          <Col xs={24} md={12}><Form.Item name="essentialRequirements" label="Essential requirements (one per line)"><Input.TextArea autoSize={{ minRows: 4, maxRows: 12 }} /></Form.Item></Col>
          <Col xs={24} md={12}><Form.Item name="preferredQualifications" label="Preferred qualifications (one per line)"><Input.TextArea autoSize={{ minRows: 4, maxRows: 12 }} /></Form.Item></Col>
          <Col xs={24} md={12}><Form.Item name="responsibilities" label="Responsibilities (one per line)"><Input.TextArea autoSize={{ minRows: 4, maxRows: 12 }} /></Form.Item></Col>
          <Col xs={24} md={12}><Form.Item name="questions" label="Application questions (one per line)"><Input.TextArea autoSize={{ minRows: 4, maxRows: 12 }} /></Form.Item></Col>
          <Col xs={24} md={12}><Form.Item name="educationRequirement" label="Education requirement"><Input /></Form.Item></Col>
          <Col xs={24} md={12}><Form.Item name="companyDescription" label="About the company"><Input.TextArea autoSize={{ minRows: 1, maxRows: 4 }} /></Form.Item></Col>
          <Col xs={24} md={12}><Form.Item name="applicationUrl" label="Application form URL"><Input /></Form.Item></Col>
          <Col xs={24} md={6}><Form.Item name="applicationEmail" label="Application email"><Input /></Form.Item></Col>
          <Col xs={24} md={6}><Form.Item name="deadline" label="Deadline"><Input /></Form.Item></Col>
          <Col xs={24}><Form.Item name="applicationInstructions" label="Application instructions"><Input.TextArea autoSize={{ minRows: 2, maxRows: 6 }} /></Form.Item></Col>
        </Row>
        <Button type="primary" htmlType="submit" loading={saving} size="large">Save & analyze match</Button>
      </Form>
      <Collapse style={{ marginTop: 20 }} items={[
        { key: 'raw', label: 'Original text', children: <div className="am-pre" style={{ maxHeight: 400, overflow: 'auto', fontSize: 13 }}>{job.rawText}</div> },
        ...(job.screenshots?.length ? [{ key: 'img', label: `Screenshots (${job.screenshots.length})`, children: <Space wrap>{job.screenshots.map((s) => <Image key={s.fileId} width={180} src={fileUrl(s.fileId)} />)}</Space> }] : []),
      ]} />
    </>
  );
}
