Feature: Updates of the source issue

  A source of the team sets the status and the assignee of its issue when a
  person takes the issue from the inbox, and when the item is done. Devyard
  asks the person before each update, in the dialog of the action.

  Background:
    Given the example team "web" with the workflow "delivery"
    And the fake agent reports:
      | phase      | round | outcome    |
      | specifying | 1     | spec-ready |
      | building   | 1     | built      |
      | reviewing  | 1     | reviewed   |

  Scenario: A taken GitHub issue moves to in progress for me, and to QA when it is done
    Given GitHub has the issue "acme/acme-web#5" "Export the report as CSV"
    When a person refreshes the inbox
    Then the inbox would set the status "In Progress" and the assignee "me" of "acme/acme-web#5"
    When a person accepts "acme/acme-web#5" into "delivery" and updates the source
    Then the item of "acme/acme-web#5" has the key "ACME_WEB-5"
    And GitHub shows "acme/acme-web#5" with the label "In Progress"
    And GitHub shows "acme/acme-web#5" assigned to "ada"
    And "acme/acme-web#5" waits in "spec-review"
    When a person approves the spec
    Then "acme/acme-web#5" waits in "code-review"
    When a person marks "acme/acme-web#5" as done and updates the source
    Then GitHub shows "acme/acme-web#5" assigned to "grace"
    And GitHub shows "acme/acme-web#5" closed

  Scenario: A person skips the update when taking the issue, and closes the issue when settling the item
    Given GitHub has the issue "acme/acme-web#6" "Show the totals of the export"
    When a person refreshes the inbox
    And a person accepts "acme/acme-web#6" into "delivery" without updating the source
    Then "acme/acme-web#6" waits in "spec-review"
    When a person settles "acme/acme-web#6" and updates the source
    Then GitHub shows "acme/acme-web#6" closed
    And GitHub shows "acme/acme-web#6" without an assignee
