// Profile seeds.
// - ownerProfile(): Riham Hassen's verified starting profile. Used ONLY when the platform owner sets up
//   their account with the "preload" option – never for anyone else.
// - emptyProfile(): the starting point for every other user, filled in by onboarding.
// Unknown details (email, phone, LinkedIn, dates, degree title...) are left blank on purpose.
import { newId } from '../db.js';

/** Shared shape of a career profile. */
export function emptyProfile({ name = '', email = '', country = '', location = '' } = {}) {
  const city = location.split(',')[0]?.trim() || '';
  return {
    profileStatus: 'draft', // becomes 'active' only after the user confirms it
    onboarding: { status: 'not_started', qid: null, ctx: {}, history: [] },
    personal: { fullName: name, headline: '', email, phone: '', location: location || [city, country].filter(Boolean).join(', '), city, country, linkedin: '', github: '', portfolio: '', website: '' },
    summary: '',
    languages: [], education: [], experience: [], projects: [], certifications: [], references: [], links: [],
    skills: {}, skillLevels: {}, learning: [],
    preferences: {
      careerStage: '', targetRoles: [], priorities: [], workModes: [], countries: [], levels: [],
      salaryExpectation: '', salaryMin: null, salaryCurrency: '', currencies: [], salaryPeriod: 'year',
      availability: '', noticePeriod: '', requiresSponsorship: null, workAuthorization: '', willingToRelocate: null,
      howDidYouHear: '', gender: '', pronouns: '',
    },
    cvUploads: [], pendingChanges: [],
  };
}

export function ownerProfile() {
  return {
    ...emptyProfile(),
    profileStatus: 'active',
    onboarding: { status: 'complete', qid: null, ctx: {}, history: [] },
    skillLevels: {},
    learning: [],
    personal: {
      fullName: 'Riham Hassen',
      headline: '',
      email: '',
      phone: '',
      location: 'Addis Ababa, Ethiopia',
      city: 'Addis Ababa',
      country: 'Ethiopia',
      linkedin: '',
      github: 'https://github.com/Riham-Awol',
      portfolio: '',
      website: '',
    },
    summary: '',
    languages: [
      { id: newId(), name: 'English', proficiency: '' },
      { id: newId(), name: 'Amharic', proficiency: '' },
    ],
    education: [
      {
        id: newId(),
        institution: 'Hilcoe School of Technology and Computer Science',
        degree: '',
        field: 'Computer Science',
        status: 'Graduated',
        startDate: '',
        endDate: '',
        location: 'Addis Ababa, Ethiopia',
        details: '',
      },
    ],
    experience: [
      {
        id: newId(),
        company: 'EthSwitch',
        title: 'QA / Graduate Trainee',
        location: 'Addis Ababa, Ethiopia',
        startDate: '',
        endDate: '',
        current: true,
        industry: 'Digital payments / Fintech',
        bullets: [
          'Assigned to Quality Assurance within the Ethiopian digital payments and financial technology environment.',
          'Exposure to software quality assurance and testing workflows, including functional testing, regression testing and software validation.',
          'Exposure to API testing with Postman, writing test cases and reporting defects.',
          'Exposure to test automation with Playwright, performance testing and OWASP-based security testing.',
        ],
        skills: ['Manual Testing', 'Functional Testing', 'API Testing', 'Regression Testing', 'Test Case Development', 'Defect Reporting', 'Postman', 'Playwright', 'Performance Testing', 'OWASP Security Testing'],
      },
      {
        id: newId(),
        company: 'Tofi Technologies',
        title: 'Frontend Developer',
        location: '',
        startDate: '2024-09',
        endDate: '2025-02',
        current: false,
        industry: 'Software',
        bullets: [
          'Worked on the frontend of an agency management web application.',
          'Developed user interface features using React.',
        ],
        skills: ['React', 'JavaScript', 'HTML', 'CSS'],
      },
    ],
    skills: {
      Frontend: ['HTML', 'CSS', 'JavaScript', 'React', 'Ant Design', 'Tailwind CSS'],
      Backend: ['Node.js', 'REST APIs'],
      Databases: ['MySQL', 'MongoDB', 'Firebase / Firestore'],
      'Mobile Development': ['Flutter', 'Capacitor'],
      'Quality Assurance': ['Manual Testing', 'Functional Testing', 'API Testing', 'Regression Testing', 'Test Case Development', 'Defect Reporting', 'Postman', 'Playwright', 'Performance Testing', 'OWASP Security Testing'],
      Other: ['UI/UX Design', 'Agile', 'Git', 'GitHub'],
    },
    projects: [
      {
        id: newId(),
        name: 'UniMate – Smart Campus Application',
        role: '',
        technologies: ['Flutter', 'Firebase'],
        description: 'A student-focused digital campus management application built with Flutter and Firebase.',
        bullets: [
          'Built with Flutter and integrated with Firebase.',
          'Features include timetables, QR-code attendance, assignments, a digital student ID and campus services.',
        ],
        githubUrl: '', liveUrl: '', screenshots: [],
      },
      {
        id: newId(),
        name: 'Inventory Management System',
        role: '',
        technologies: [],
        description: 'A web-based inventory management system.',
        bullets: [],
        githubUrl: '', liveUrl: '', screenshots: [],
        needsDetails: true,
      },
      {
        id: newId(),
        name: 'Mentee-Mentor Platform',
        role: '',
        technologies: ['React', 'Node.js', 'MongoDB'],
        description: 'A mentorship platform connecting mentees with mentors.',
        bullets: ['Built with a React frontend, a Node.js backend and a MongoDB database.'],
        githubUrl: '', liveUrl: '', screenshots: [],
      },
      {
        id: newId(),
        name: 'Famour Android Application',
        role: '',
        technologies: ['Capacitor', 'Android'],
        description: 'An Android application built with Capacitor that wraps a web application into an Android APK (package name: com.famour.app).',
        bullets: ['Packaged a web application as a native Android APK using Capacitor (package com.famour.app).'],
        githubUrl: '', liveUrl: '', screenshots: [],
      },
      {
        id: newId(),
        name: 'Agency Management System',
        role: 'Frontend Developer (Tofi Technologies)',
        technologies: ['React'],
        description: 'Frontend development of an agency management web application at Tofi Technologies.',
        bullets: ['React-based frontend development as part of the Tofi Technologies team.'],
        githubUrl: '', liveUrl: '', screenshots: [],
      },
    ],
    certifications: [],
    references: [],
    links: [],
    preferences: {
      salaryExpectation: '',
      salaryMin: null,
      salaryCurrency: 'USD',
      salaryPeriod: 'year',
      availability: '',
      noticePeriod: '',
      startDate: '',
      requiresSponsorship: null, // unknown until Riham answers
      workAuthorization: '',
      willingToRelocate: null,
      careerStage: 'graduate',
      workModes: ['remote', 'hybrid', 'onsite'],
      countries: ['Ethiopia'],
      levels: ['internship', 'junior'],
      currencies: ['USD'],
      priorities: [
        'International remote technology jobs',
        'Remote jobs paying in USD',
        'International companies hiring globally',
        'Software engineering positions',
        'Backend and full-stack development',
        'QA automation and software testing',
        'Fintech and digital payments',
        'Database and API development',
        'Cybersecurity and technology-related opportunities',
        'Local Ethiopian technology opportunities',
      ],
      targetRoles: [
        'Junior Software Engineer', 'Frontend Developer', 'React Developer', 'Backend Developer', 'Node.js Developer',
        'Full Stack Developer', 'QA Engineer', 'QA Automation Engineer', 'Software Tester', 'API Tester',
        'Fintech Software Engineer', 'Graduate Software Developer', 'Technical Support Engineer', 'Entry-Level DevOps Engineer',
      ],
      seniority: ['Internship', 'Graduate', 'Entry-level', 'Junior', 'Mid-level (suitable)'],
      howDidYouHear: '',
      gender: '', pronouns: '', // optional EEO answers – only used if filled in
    },
    cvUploads: [],
    pendingChanges: [],
  };
}
