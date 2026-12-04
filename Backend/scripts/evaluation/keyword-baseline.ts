import type { InquiryCategory } from '../../src/services/inquiry-training.js';

// Fixed comparison method. Count distinct literal topic words, with ties and no hits sent to review.
const keywords = {
  academic_advising: ['advising', 'adviser', 'advisor', 'prerequisite', 'backlog', 'tagapayo', 'bagsak', 'yunit'],
  schedule_concern: ['schedule', 'timetable', 'overlap', 'conflict', 'oras', 'iskedyul', 'magkasabay'],
  classroom_updates: ['room', 'classroom', 'building', 'venue', 'silid', 'gusali', 'palapag'],
  document_inquiry: ['document', 'transcript', 'form', 'certificate', 'sertipiko', 'kopya', 'katibayan'],
  department_information: ['office', 'department', 'announcement', 'contact', 'opisina', 'tanggapan', 'anunsyo'],
} satisfies Record<Exclude<InquiryCategory, 'human_review'>, string[]>;

export function keywordBaseline(text: string): InquiryCategory {
  const words = new Set(text.normalize('NFKC').toLowerCase().match(/\p{L}+/gu) ?? []);
  let category: InquiryCategory = 'human_review';
  let highScore = 0;
  for (const label of Object.keys(keywords) as (keyof typeof keywords)[]) {
    const score = keywords[label].filter(word => words.has(word)).length;
    if (score > highScore) {
      highScore = score;
      category = label;
    } else if (score === highScore) {
      category = 'human_review';
    }
  }
  return category;
}
