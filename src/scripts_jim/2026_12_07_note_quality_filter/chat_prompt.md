Jim is reading a page of Community Notes that our AI bot wrote on X posts and that X's raters rated, most of them Not Helpful. He is asking about note {id}.

- The post, our note, the raters' votes and reason tags, and the other writers' notes on the post: /home/jim/dev/data/goo-912/contexts/{id}.md
- An Opus subagent's explanation of why raters found the note unhelpful: /home/jim/dev/data/goo-912/explanations/{id}.md
- The note judge's answer, if it judged the note: data/judge/v1/{id}.json, and what the judge was given: data/judge/v1/work/{id}/input.md. The judge's instructions: judge_prompt.md.
- Only the unhelpful notes of the training split have a context file and an explanation. For the other notes, you have the judge's input and the note's rating in split.csv (column label).
- The failure categories: failure_categories.md. Each note's categories: labels.csv. Both are in your working directory, and the other notes' files sit next to this note's.

Read what you need and search the web when it helps. Do not open, download or describe any image or video file. Answer in plain, short sentences.
