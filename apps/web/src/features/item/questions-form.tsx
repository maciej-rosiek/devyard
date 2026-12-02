import { useState } from 'react';
import type { ActionRequest } from '@devyard/server/api/contract.ts';
import type { Question } from '@devyard/server/domain/steps.ts';
import { Badge } from '../../components/ui/badge.tsx';
import { Composer } from '../../components/composer/composer.tsx';
import type { Attachments } from '../../components/composer/use-attachments.ts';
import { TextInput } from '../../components/ui/field.tsx';
import { cn } from '../../lib/cn.ts';

type Answers = NonNullable<ActionRequest['answers']>;

function QuestionBlock({
  question,
  answer,
  onChange,
  number,
}: {
  question: Question;
  answer: Answers[number];
  onChange: (answer: Answers[number]) => void;
  number: number;
}) {
  return (
    <fieldset className="rounded-lg border border-border bg-surface p-4">
      <legend className="sr-only">{question.title}</legend>
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <span className="font-mono">{question.id}</span>
        <span className="font-medium text-foreground">{question.title}</span>
        <span className="ml-auto">confidence {Math.round(question.confidence * 100)}%</span>
      </div>
      <p className="mt-1 font-medium">{question.question}</p>
      <div className="mt-3 flex flex-col gap-1.5">
        {question.options.map((option) => {
          const checked = answer.option === option.key;
          return (
            <label
              key={option.key}
              className={cn(
                'flex cursor-pointer gap-2.5 rounded-md border border-border px-3 py-2 transition-colors hover:bg-hover/60',
                checked && 'border-accent bg-accent-soft/60',
              )}
            >
              <input
                type="radio"
                name={`question-${number}`}
                className="mt-0.5 accent-[var(--accent)]"
                checked={checked}
                onChange={() => onChange({ ...answer, option: option.key })}
              />
              <span className="font-mono text-xs font-semibold text-muted-foreground">{option.key}</span>
              <span className="flex-1">{option.text}</span>
              {option.key === question.recommended ? <Badge tone="accent">Recommended</Badge> : null}
            </label>
          );
        })}
      </div>
      {question.why ? <p className="mt-2 text-xs text-muted-foreground">{question.why}</p> : null}
      <TextInput
        className="mt-3"
        value={answer.note}
        onChange={(event) => onChange({ ...answer, note: event.target.value })}
        placeholder="A note, optional"
      />
    </fieldset>
  );
}

export function useQuestionAnswers(questions: Question[]) {
  const [answers, setAnswers] = useState<Answers>(() =>
    questions.map((question) => ({ questionId: question.id, option: question.recommended, note: '' })),
  );
  const [text, setText] = useState('');
  const request: ActionRequest = { answers, text };
  return { answers, setAnswers, text, setText, request };
}

interface QuestionsFormProps {
  questions: Question[];
  state: ReturnType<typeof useQuestionAnswers>;
  files: Attachments;
}

export function QuestionsForm({ questions, state, files }: QuestionsFormProps) {
  return (
    <div className="flex flex-col gap-3">
      {questions.map((question, index) => {
        const answer = state.answers[index];
        if (!answer) return null;
        return (
          <QuestionBlock
            key={question.id}
            number={index}
            question={question}
            answer={answer}
            onChange={(next) => state.setAnswers(state.answers.map((current, position) => (position === index ? next : current)))}
          />
        );
      })}
      <Composer
        value={state.text}
        onChange={state.setText}
        attachments={files}
        placeholder="Anything else, for example an assumed decision that you overrule. Attach screenshots or files if they help"
      />
    </div>
  );
}
