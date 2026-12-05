# Design: <feature>

For everyday, non-technical people first; the CLI and API are the power layer.

## Flows
1. <step by step, from what the person sees first to the result>

## Screens and states
| Place | Normal | Empty | Loading / slow | Error (and the fix we show) | On a phone |
| --- | --- | --- | --- | --- | --- |
| <screen / part> | | | | | |

## Words on screen
| Where | Text | Why this wording |
| --- | --- | --- |
| <button / line / error> | "<exact text>" | <plain, honest, says what to do> |

## CLI output (if any)
```
<exact output>
```

## Privacy cues
<What the person can see about where their words go; claim only what the code checks.>

## Accessibility
- Keyboard: ...
- Screen reader labels: ...
- Contrast / sizes / tap targets: ...

## Constraints from the page
<CSP: no inline code, no HTML from the model; plain-HTTP phones have no secure-context APIs; anything else relevant.>

## Not designed yet
- ...
