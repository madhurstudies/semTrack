// SIT Pune B.Tech CSE 2025-29 programme structure (docs/SIT PuneBTech CSE.pdf, Annexure A), semesters 4-6.
// Each course: [code, title, credits, ca] where ca = continuous-assessment share of the total marks, % (rest = end-sem exam).
// Electives are a placeholder course with `options` to pick from.
import { uid } from './core.js';

export const PROGRAMME_CREDITS = 160;
export const SEMESTER_CREDITS = { 1: 20, 2: 20, 3: 20, 4: 20, 5: 22, 6: 22, 7: 22, 8: 14 };
export const GRADING = {
  scale: 'O 10 · A+ 9 · A 8 · B+ 7 · B 6 · C 5 · P 4 · F 0',
  rules: [
    'Grades are relative: your grade depends on how the class does, so mark cut-offs change every exam. The % bands in semTrack are only an estimate.',
    'Theory courses are usually 40% continuous assessment (CA) and 60% end-semester exam (ESE); labs 60% CA and 40% ESE; some courses are 100% CA.',
    'To pass a course you need grade P (4) or better, and at least 40% absolute marks in CA and in ESE separately.',
    'SGPA = sum of (credits × grade point) ÷ credits for the semester. CGPA is the same over every semester.',
    'The degree needs a CGPA of at least 4.00 over 160 credits.',
  ],
};

const OPEN = ['Quantum Computing for Engineers', 'Mathematics for Data Science', 'Smart Cities Planning and Management', 'Intelligent Waste Management Techniques',
  'Engineering Simulation and Modeling Tools', 'Medical Electronics', '3D Printing and Prototyping', 'Battery Management Systems',
  'Fundamentals of Machine Learning', 'AI System Development', 'Fundamentals of Robotics and Automation', 'Robotic Process Automation'];
export const CATALOG = {
  4: [
    ['TE7689', 'Statistics and Probability', 3, 40], ['P5230', 'Design Thinking', 1, 100], ['P4801', 'Computer Networks', 4, 45],
    ['P4803', 'Design and Analysis of Algorithms', 3, 47], ['P4808', 'Data Management and Visualization', 3, 47],
    ['P4868', 'Advanced Python Lab', 1, 60], ['TE7290', 'Project Based Learning-I', 2, 100],
    ['OE4', 'Open elective', 3, 40, OPEN],
  ],
  5: [
    ['P4810', 'Theory of Computation', 3, 40], ['P4814', 'Cryptography and Information Security', 3, 47],
    ['P4816', 'Data Science and Business Intelligence', 3, 47], ['P4818', 'Cloud Computing', 3, 47],
    ['T2646', 'Entrepreneurship Venture', 1, 100], ['T8000', 'Service Learning', 2, 100],
    ['PE5', 'Programme elective', 4, 100, ['Cloud Computing Tools and Techniques', 'Advanced Computer Networks', 'Advances in Machine Learning',
      'Data Warehousing and Mining', 'Essentials of Augmented and Virtual Reality', 'IoT Data Analytics']],
    ['OE5', 'Open elective', 3, 40, ['Financial Mathematics', 'Advanced Materials', 'Sustainability Engineering- Design and Innovation',
      'Occupational Health and Safety Management', 'Embedded System and IoT', 'Basics of 5G Technology', 'Electric and Hybrid Vehicles',
      'Six Sigma', 'Optimization for ML Systems', 'Deep Learning Essentials', 'Industrial Robotics', 'PLC and SCADA']],
  ],
  6: [
    ['F0003', 'Flexi-Credit Course', 3, 100], ['P4813', 'Compiler Design', 3, 47], ['P4815', 'Distributed System', 3, 47],
    ['P4817', 'Blockchain Technology', 3, 47], ['P4406', 'Organizational Behaviour', 1, 100], ['TE7291', 'Project Based Learning-II', 2, 100],
    ['PE6', 'Programme elective', 4, 100, ['DevOps', 'Malware Analysis and Secure Coding', 'Computer Vision Applications', 'Pattern Recognition',
      'Advanced Databases', 'AR and VR Applications', 'IoT Security']],
    ['OE6', 'Open elective', 3, 40, ['Bioinformatics', 'Introduction to Space Science', 'GIS and Remote Sensing Analytics',
      'Environmental Impact Assessment', 'Renewable Energy Systems', 'Semiconductor Technology Trends', 'Supply Chain Management',
      'Smart Manufacturing and Introduction of Industry 5.0', 'Gen AI Tools and Techniques', 'Data Engineering and Applications',
      'Mobile Robotics', 'Introduction to Aerial Robotics and Drone Technology']],
  ],
};

// The semester number in "Semester 4", or null.
export const semNumber = sem => Number(/\d+/.exec(sem.name)?.[0] ?? sem.id) || null;
export const courseFor = (sem, code) => CATALOG[semNumber(sem)]?.find(c => c[0] === code) ?? null;
export const subjectFrom = ([code, name, credits, ca]) => ({ id: uid(), name, code, credits, grade: null, ca, archived: false, color: null });

// One-time: fill semesters 4-6 that have no subjects with their syllabus courses. Returns true if it changed data.
export function seedSyllabus(data) {
  if (data.seeded) return false;
  for (const sem of data.semesters) if (!sem.subjects.length && CATALOG[semNumber(sem)]) sem.subjects = CATALOG[semNumber(sem)].map(subjectFrom);
  data.seeded = true;
  return true;
}
