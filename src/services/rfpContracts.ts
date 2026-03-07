import {
  collection,
  addDoc,
  updateDoc,
  deleteDoc,
  doc,
  serverTimestamp,
} from "firebase/firestore";
import { db } from "./firebase";

export interface SavedRfp {
  id: string;
  title: string;
  description: string;
  organization_name: string;
  category: string;
  budget: string;
  deadline: string;
  industry: string;
  template: string;
  qa_score: number;
  sections: Record<string, string>;
  section_labels: Record<string, string>;
  pdf_base64: string;
  status: "draft" | "open" | "closed";
  posted_by: string;
  posted_by_name: string;
  created_at: string;
}

/** Save a generated RFP as a draft in Firestore */
export async function saveRfpDraft(params: {
  userId: string;
  userName: string;
  projectTitle: string;
  organizationName: string;
  category: string;
  template: string;
  qaScore: number;
  sections: Record<string, string>;
  sectionLabels: Record<string, string>;
  pdfBase64: string;
}): Promise<string> {
  const docRef = await addDoc(collection(db, "contracts"), {
    title: params.projectTitle,
    description: params.sections["executive_summary"]?.slice(0, 500) || params.projectTitle,
    organization_name: params.organizationName,
    category: params.category,
    budget: "",
    deadline: "",
    industry: params.category,
    template: params.template,
    qa_score: params.qaScore,
    sections: params.sections,
    section_labels: params.sectionLabels,
    pdf_base64: params.pdfBase64,
    status: "draft",
    posted_by: params.userId,
    posted_by_name: params.userName,
    created_at: serverTimestamp(),
  });
  return docRef.id;
}

/** Approve a draft RFP → sets status to "open" so vendors can see it */
export async function approveRfp(contractId: string): Promise<void> {
  await updateDoc(doc(db, "contracts", contractId), {
    status: "open",
    approved_at: serverTimestamp(),
  });
}

/** Delete a draft RFP */
export async function deleteRfp(contractId: string): Promise<void> {
  await deleteDoc(doc(db, "contracts", contractId));
}
