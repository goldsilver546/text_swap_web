import React, { useEffect, useState } from 'react';
import { CheckCircle2, X } from 'lucide-react';
import { LEGAL_DOCUMENTS } from '../data/landingContent';
import type { InfoModalTopic } from '../types/textswap';

interface InfoModalProps {
  topic: InfoModalTopic | null;
  onClose: () => void;
}

export const InfoModal: React.FC<InfoModalProps> = ({ topic, onClose }) => {
  const [contactEmail, setContactEmail] = useState('');
  const [contactMessage, setContactMessage] = useState('');
  const [contactError, setContactError] = useState<string | null>(null);
  const [contactSent, setContactSent] = useState(false);

  useEffect(() => {
    if (!topic) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [topic, onClose]);

  useEffect(() => {
    setContactError(null);
    setContactSent(false);
  }, [topic]);

  if (!topic) return null;

  const handleContactSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailPattern.test(contactEmail.trim())) {
      setContactError('Please enter a valid email address.');
      return;
    }
    if (contactMessage.trim().length < 10) {
      setContactError('Please include a short message (at least 10 characters).');
      return;
    }
    setContactError(null);
    setContactSent(true);
    setContactEmail('');
    setContactMessage('');
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="info-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#1B1C19]/45 p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-lg rounded-2xl border border-[#E4E4DC] bg-white shadow-xl overflow-hidden">
        <div className="flex items-center justify-between gap-4 px-6 py-4 border-b border-[#E6E6DF]">
          <div>
            <h2 id="info-modal-title" className="font-display text-lg font-semibold text-[#1B1C19]">
              {topic === 'contact' ? 'Contact support' : LEGAL_DOCUMENTS[topic].title}
            </h2>
            {topic !== 'contact' && (
              <p className="text-xs text-[#74766E] mt-0.5">{LEGAL_DOCUMENTS[topic].updatedAt}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-2 rounded-lg text-[#74766E] hover:text-[#1B1C19] hover:bg-[#EEEEE9] transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="p-6 max-h-[75vh] overflow-y-auto">
          {topic === 'contact' ? (
            contactSent ? (
              <div
                role="status"
                className="flex items-start gap-3 rounded-xl border border-[#C3DBA0] bg-[#F1F6E9] p-4 text-sm text-[#2D4418]"
              >
                <CheckCircle2 className="w-5 h-5 text-[#4D7529] shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <p className="font-medium">Message received</p>
                  <p className="mt-1 text-[#3D5923]">
                    Thanks for reaching out. Our support team replies within 1 business day.
                  </p>
                </div>
              </div>
            ) : (
              <form onSubmit={handleContactSubmit} noValidate className="space-y-4">
                <div>
                  <label htmlFor="contact-email" className="block text-sm font-medium text-[#3A3C36]">
                    Your email
                  </label>
                  <input
                    id="contact-email"
                    type="email"
                    value={contactEmail}
                    onChange={(e) => setContactEmail(e.target.value)}
                    placeholder="you@company.com"
                    className="mt-1.5 w-full px-3.5 py-2.5 text-sm border border-[#D4D4CC] rounded-lg focus:border-[#557C2B] focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="contact-message" className="block text-sm font-medium text-[#3A3C36]">
                    Message
                  </label>
                  <textarea
                    id="contact-message"
                    rows={4}
                    value={contactMessage}
                    onChange={(e) => setContactMessage(e.target.value)}
                    placeholder="Tell us about your poster edit, billing question, or feedback..."
                    className="mt-1.5 w-full px-3.5 py-2.5 text-sm border border-[#D4D4CC] rounded-lg focus:border-[#557C2B] focus:outline-none resize-y"
                  />
                </div>
                {contactError && (
                  <p role="alert" className="text-xs text-red-700">
                    {contactError}
                  </p>
                )}
                <div className="flex justify-end gap-3 pt-2">
                  <button
                    type="button"
                    onClick={onClose}
                    className="px-4 py-2 text-sm font-medium text-[#3A3C36] bg-white border border-[#D4D4CC] rounded-lg hover:bg-[#EEEEE9] cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2 text-sm font-medium text-white bg-[#1B1C19] rounded-lg hover:bg-[#30322C] cursor-pointer"
                  >
                    Send message
                  </button>
                </div>
              </form>
            )
          ) : (
            <div className="space-y-5 text-sm text-[#5E6059] leading-relaxed">
              {LEGAL_DOCUMENTS[topic].sections.map((section) => (
                <section key={section.heading}>
                  <h3 className="font-display text-sm font-semibold text-[#1B1C19]">
                    {section.heading}
                  </h3>
                  <p className="mt-1.5">{section.body}</p>
                </section>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
