Feature: A failing gate

  Background:
    Given the example team "web" with the workflow "delivery"
    And the fake agent reports:
      | phase      | round | outcome    | writes |
      | specifying | 1     | spec-ready | no     |
      | building   | 1     | built      | no     |
      | building   | 2     | built      | yes    |
      | reviewing  | 1     | reviewed   | no     |

  Scenario: The gate fails, the item goes back to the build, then the gate passes
    Given the item "DEMO-2" in "ready"
    Then "DEMO-2" waits in "spec-review"
    When a person approves the spec
    Then "DEMO-2" waits in "code-review"
    And the gate of "DEMO-2" failed 1 time
    And the gate of "DEMO-2" passed 1 time
