Feature: Split and merge items

  A person splits an item into several, and merges several items into one.
  An agent proposes the split and writes the merged item; the person decides.

  Background:
    Given the example team "web" with the workflow "delivery"
    And the fake agent reports:
      | phase      | round | outcome    | splits                       | title           |
      | specifying | 1     | spec-ready |                              |                 |
      | split      | 1     | proposed   | Export as CSV; Export as PDF |                 |
      | merge      | 1     | merged     |                              | One export menu |

  Scenario: A split item waits for its items and is done when they are
    Given the item "DEMO-1" in "ready"
    When Devyard works on the items
    Then "DEMO-1" waits in "spec-review"
    When a person splits "DEMO-1" with the comment "one item per format"
    Then "DEMO-1" proposes the items "Export as CSV, Export as PDF"
    When a person creates the proposed items of "DEMO-1"
    Then "DEMO-1" is split into "WEB-F1-1, WEB-F1-2"
    And "WEB-F1-1" waits in "spec-review"
    And "WEB-F1-2" waits in "spec-review"
    When a person settles "WEB-F1-1"
    And a person settles "WEB-F1-2"
    Then "DEMO-1" waits in "done"

  Scenario: Two items merge into one, and the agent writes the merged title
    Given the item "A" in "ready"
    And the item "B" in "ready"
    When Devyard works on the items
    Then "A" waits in "spec-review"
    And "B" waits in "spec-review"
    When a person merges "B" into "A" with the comment "one menu for every format"
    Then "B" is archived as merged into "A"
    And "A" gets the title "One export menu"
