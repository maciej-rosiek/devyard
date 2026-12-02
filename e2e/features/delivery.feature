Feature: Delivery of an item

  An item goes from ready through the questions, the spec review, the build,
  the gate and the review to the code review, over HTTP, with a fake agent.

  Background:
    Given the example team "web" with the workflow "delivery"
    And the fake agent reports:
      | phase      | round | outcome     | asks            |
      | specifying | 1     | needs-input | Which site?     |
      | specifying | 2     | spec-ready  |                 |
      | building   | 1     | built       |                 |
      | reviewing  | 1     | reviewed    |                 |

  Scenario: An item goes from ready to code review
    Given the item "DEMO-1" in "ready"
    When Devyard works on the items
    Then "DEMO-1" waits in "needs-input" with the question "Which site?"
    When a person answers "Q1" with option "a"
    Then "DEMO-1" waits in "spec-review"
    When a person approves the spec
    Then "DEMO-1" waits in "code-review"
    And the branch of "DEMO-1" has a commit
    And the gate of "DEMO-1" passed 1 time
    And the board sent an event for "DEMO-1"
