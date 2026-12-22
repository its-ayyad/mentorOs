// Engineering skill catalog: what each skill covers, what to learn next at each
// level, practice projects, and a short conceptual quiz. The quiz is graded on
// the server and can demonstrate at most level 3 (solid concepts); levels 4–5
// need practical evidence such as projects, contest results or code review.

export interface QuizQuestion {
  id: string;
  prompt: string;
  options: string[];
  answer: number; // index into options
  explanation: string;
  topic: string;
}

export interface SkillDef {
  key: string;
  name: string;
  group: "Foundations" | "Languages" | "Algorithms" | "Systems" | "Engineering";
  description: string;
  prerequisites: string[];
  /** Next topics by current level band: [0–1], [2–3], [4–5]. */
  nextTopics: [string[], string[], string[]];
  projects: string[];
  quiz: QuizQuestion[];
}

export const LEVELS = [
  { value: 0, label: "None", description: "Haven't studied it yet." },
  { value: 1, label: "Beginner", description: "Know the vocabulary; need guidance for simple tasks." },
  { value: 2, label: "Elementary", description: "Can do simple tasks alone with references." },
  { value: 3, label: "Intermediate", description: "Solid concepts; can build typical things independently." },
  { value: 4, label: "Advanced", description: "Handles non-trivial work, makes good trade-offs, can teach it." },
  { value: 5, label: "Expert", description: "Deep, proven expertise; recognised by results." },
] as const;

export const QUIZ_LEVEL_CAP = 3;

const CATALOG: SkillDef[] = [
  {
    key: "fundamentals",
    name: "Programming Fundamentals",
    group: "Foundations",
    description: "Variables, control flow, functions, recursion, memory model basics, debugging and reading code.",
    prerequisites: [],
    nextTopics: [
      ["Control flow and functions", "Arrays and strings", "Recursion basics", "Using a debugger"],
      ["Pointers/references and memory", "Big-O reasoning", "Writing clean functions", "Unit testing basics"],
      ["Language internals", "Performance profiling", "Teaching fundamentals to others"],
    ],
    projects: ["Command-line to-do app with file persistence", "Text-based game with save/load", "Small expression calculator"],
    quiz: [
      { id: "f1", topic: "Recursion", prompt: "What is required for a recursive function to terminate?", options: ["A loop inside the function", "A base case that is eventually reached", "A global variable", "Tail-call optimisation"], answer: 1, explanation: "Each recursive call must move toward a base case that returns without recursing." },
      { id: "f2", topic: "Integer arithmetic", prompt: "In C++, Java and most languages, what does 7 / 2 evaluate to when both operands are integers?", options: ["3.5", "4", "3", "It is a compile error"], answer: 2, explanation: "Integer division truncates toward zero, so 7 / 2 is 3." },
      { id: "f3", topic: "Scope", prompt: "A variable declared inside a loop body (block scope) is…", options: ["Visible everywhere in the file", "Only visible inside that block", "Visible in the calling function", "Shared between threads automatically"], answer: 1, explanation: "Block-scoped variables exist only within the enclosing braces." },
      { id: "f4", topic: "Off-by-one", prompt: "How many times does `for (int i = 0; i <= n; i++)` run?", options: ["n - 1", "n", "n + 1", "Depends on the compiler"], answer: 2, explanation: "i takes the values 0..n inclusive: n + 1 iterations." },
      { id: "f5", topic: "Pass by value", prompt: "In Java, when you pass an object to a method and the method reassigns its parameter to a new object, what happens to the caller's variable?", options: ["It now points to the new object", "It is unchanged", "It becomes null", "A compile error occurs"], answer: 1, explanation: "Java passes references by value; reassigning the parameter does not affect the caller's variable." },
    ],
  },
  {
    key: "cpp",
    name: "C++",
    group: "Languages",
    description: "Modern C++: value semantics, references, RAII, the STL, templates and memory management.",
    prerequisites: ["fundamentals"],
    nextTopics: [
      ["Syntax, references vs pointers", "std::vector, std::string", "Functions and overloading", "Compiling and linking"],
      ["RAII and smart pointers", "STL containers and algorithms", "Move semantics", "Classes and the rule of 0/3/5"],
      ["Templates and concepts", "Undefined behaviour and sanitizers", "Concurrency (std::thread, atomics)", "Performance and cache behaviour"],
    ],
    projects: ["Implement a dynamic array with move semantics", "LRU cache with std::list + unordered_map", "Thread-safe bounded queue"],
    quiz: [
      { id: "c1", topic: "RAII", prompt: "What does RAII guarantee?", options: ["Objects are always heap-allocated", "Resources are released when the owning object goes out of scope", "Garbage collection runs at scope exit", "Exceptions cannot be thrown"], answer: 1, explanation: "Resource Acquisition Is Initialisation ties a resource's lifetime to an object's lifetime; the destructor releases it." },
      { id: "c2", topic: "Smart pointers", prompt: "Which smart pointer expresses exclusive ownership and cannot be copied?", options: ["std::shared_ptr", "std::weak_ptr", "std::unique_ptr", "std::auto_ptr"], answer: 2, explanation: "std::unique_ptr is move-only and models a single owner." },
      { id: "c3", topic: "Containers", prompt: "What is the average time complexity of lookup in std::unordered_map?", options: ["O(1)", "O(log n)", "O(n)", "O(n log n)"], answer: 0, explanation: "It is a hash table: average O(1), worst case O(n)." },
      { id: "c4", topic: "Iterators", prompt: "Calling push_back on a std::vector may…", options: ["Never invalidate iterators", "Invalidate all iterators if it reallocates", "Only invalidate end()", "Sort the vector"], answer: 1, explanation: "If capacity is exceeded the vector reallocates and every iterator, pointer and reference to elements is invalidated." },
      { id: "c5", topic: "Move semantics", prompt: "What does std::move actually do?", options: ["Moves memory to a new address", "Casts its argument to an rvalue reference", "Deletes the source object", "Copies the object faster"], answer: 1, explanation: "std::move is a cast to an rvalue reference; the move constructor/assignment does the actual transfer." },
    ],
  },
  {
    key: "java_oop",
    name: "Java & OOP",
    group: "Languages",
    description: "Java language, JVM basics, collections, and object-oriented design: encapsulation, inheritance, polymorphism, interfaces.",
    prerequisites: ["fundamentals"],
    nextTopics: [
      ["Classes, objects, constructors", "Encapsulation", "ArrayList and HashMap", "Exceptions"],
      ["Interfaces and abstract classes", "Polymorphism and dynamic dispatch", "equals/hashCode contract", "Generics", "SOLID principles"],
      ["Design patterns in practice", "JVM memory and GC", "Concurrency (java.util.concurrent)", "Streams and functional style"],
    ],
    projects: ["Library management system with a clean domain model", "Bank account simulator with unit tests", "Plugin-style shape renderer using interfaces"],
    quiz: [
      { id: "j1", topic: "equals/hashCode", prompt: "If you override equals() in a Java class used as a HashMap key, you must also…", options: ["Override toString()", "Override hashCode() consistently", "Make the class final", "Implement Comparable"], answer: 1, explanation: "Equal objects must have equal hash codes or hash-based collections break." },
      { id: "j2", topic: "Polymorphism", prompt: "`Animal a = new Dog(); a.speak();` where Dog overrides speak(). Which method runs?", options: ["Animal.speak()", "Dog.speak()", "Both", "Compile error"], answer: 1, explanation: "Instance methods are dispatched on the runtime type (dynamic dispatch)." },
      { id: "j3", topic: "Interfaces", prompt: "Which statement about Java interfaces (Java 8+) is true?", options: ["They cannot contain any method bodies", "A class can implement multiple interfaces", "They can have instance fields", "They must be abstract classes"], answer: 1, explanation: "A class can implement many interfaces; interfaces may have default and static methods but no instance state." },
      { id: "j4", topic: "Strings", prompt: "How should you compare the contents of two String objects in Java?", options: ["a == b", "a.equals(b)", "a.compareTo(b) == 1", "a.hashCode() == b.hashCode()"], answer: 1, explanation: "== compares references; equals compares characters." },
      { id: "j5", topic: "SOLID", prompt: "The Liskov Substitution Principle says that…", options: ["Classes should have one reason to change", "Subtypes must be usable wherever their base type is expected without breaking correctness", "Depend on abstractions, not concretions", "Interfaces should be small"], answer: 1, explanation: "LSP: a subclass must honour the base type's contract." },
    ],
  },
  {
    key: "dsa",
    name: "Data Structures & Algorithms",
    group: "Algorithms",
    description: "Complexity analysis, core data structures, sorting/searching, graphs, dynamic programming, greedy algorithms.",
    prerequisites: ["fundamentals"],
    nextTopics: [
      ["Big-O analysis", "Arrays, stacks, queues", "Binary search", "Sorting algorithms"],
      ["Hash tables", "Trees and BSTs", "Heaps / priority queues", "BFS/DFS", "Intro dynamic programming"],
      ["Shortest paths and MST", "Advanced DP", "Segment trees / Fenwick trees", "Amortised analysis"],
    ],
    projects: ["Implement a min-heap and use it for Dijkstra", "Build a trie-based autocomplete", "Visualiser for sorting algorithms"],
    quiz: [
      { id: "d1", topic: "Binary search", prompt: "Binary search on a sorted array of n elements takes…", options: ["O(1)", "O(log n)", "O(n)", "O(n log n)"], answer: 1, explanation: "Each step halves the search interval." },
      { id: "d2", topic: "Heaps", prompt: "What is the time complexity of inserting into a binary heap with n elements?", options: ["O(1)", "O(log n)", "O(n)", "O(n log n)"], answer: 1, explanation: "Sift-up walks at most the tree height, O(log n)." },
      { id: "d3", topic: "Graphs", prompt: "Which algorithm finds shortest paths in an unweighted graph?", options: ["DFS", "BFS", "Kruskal's algorithm", "Topological sort"], answer: 1, explanation: "BFS explores by distance layers, giving shortest paths in edge count." },
      { id: "d4", topic: "Dynamic programming", prompt: "Dynamic programming applies when a problem has…", options: ["Only greedy choices", "Overlapping subproblems and optimal substructure", "No recursion", "A sorted input"], answer: 1, explanation: "DP reuses solutions to overlapping subproblems that combine into an optimal solution." },
      { id: "d5", topic: "Sorting", prompt: "What is the worst-case time complexity of quicksort with a naive pivot choice?", options: ["O(n log n)", "O(n)", "O(n²)", "O(log n)"], answer: 2, explanation: "Consistently bad pivots (e.g. already sorted input with first-element pivot) give O(n²)." },
    ],
  },
  {
    key: "competitive",
    name: "Competitive Programming",
    group: "Algorithms",
    description: "Solving algorithmic problems under time limits: pattern recognition, fast correct implementation, edge cases.",
    prerequisites: ["dsa", "cpp"],
    nextTopics: [
      ["Reading constraints to pick complexity", "Fast I/O", "Brute force then optimise", "Prefix sums"],
      ["Two pointers and sliding window", "Binary search on the answer", "Greedy proofs", "Graph modelling", "Number theory basics"],
      ["DP optimisations", "Segment trees with lazy propagation", "Combinatorics", "Virtual contests and upsolving routine"],
    ],
    projects: ["Personal template library with tested snippets", "Stress-testing script (brute vs optimised)", "Upsolve every problem from 10 virtual contests"],
    quiz: [
      { id: "cp1", topic: "Constraints", prompt: "With n ≤ 2·10^5 and a ~1 second limit, which complexity is usually safe?", options: ["O(n²)", "O(n log n)", "O(2^n)", "O(n³)"], answer: 1, explanation: "About 10^8 simple operations per second; n log n ≈ 3.6·10^6 is comfortable, n² = 4·10^10 is not." },
      { id: "cp2", topic: "Overflow", prompt: "Summing 2·10^5 values each up to 10^9 in C++ needs which type?", options: ["int", "long long", "short", "char"], answer: 1, explanation: "The sum can reach 2·10^14, beyond 32-bit int (≈2.1·10^9)." },
      { id: "cp3", topic: "Prefix sums", prompt: "After building prefix sums P with P[0] = 0, the sum of a[l..r] (1-indexed, inclusive) is…", options: ["P[r] - P[l]", "P[r] - P[l-1]", "P[r+1] - P[l]", "P[l] + P[r]"], answer: 1, explanation: "P[r] includes a[1..r]; subtract P[l-1] to remove a[1..l-1]." },
      { id: "cp4", topic: "Binary search on answer", prompt: "'Binary search on the answer' requires that the feasibility predicate is…", options: ["Random", "Monotonic", "Constant time", "Recursive"], answer: 1, explanation: "If feasible(x) implies feasible(x+1) (or the reverse), the boundary can be binary searched." },
      { id: "cp5", topic: "Modular arithmetic", prompt: "Why do problems often ask for answers modulo 10^9+7?", options: ["It is a power of two", "It is a large prime that keeps numbers within 64-bit arithmetic and allows modular inverses", "It speeds up I/O", "It is required by C++"], answer: 1, explanation: "A large prime keeps values bounded and makes division possible via Fermat inverses." },
    ],
  },
  {
    key: "os",
    name: "Operating Systems",
    group: "Systems",
    description: "Processes, threads, scheduling, synchronisation, memory management, file systems.",
    prerequisites: ["fundamentals"],
    nextTopics: [
      ["Processes vs threads", "System calls", "Basic CPU scheduling"],
      ["Synchronisation: mutexes, semaphores", "Deadlocks", "Virtual memory and paging", "File systems"],
      ["Lock-free techniques", "Kernel internals", "Performance analysis (perf, strace)", "Containers and namespaces"],
    ],
    projects: ["Write a tiny Unix shell with pipes", "Producer–consumer with semaphores", "Simulate page replacement algorithms"],
    quiz: [
      { id: "o1", topic: "Processes vs threads", prompt: "Threads of the same process share…", options: ["Nothing", "The address space (heap, globals) but each has its own stack", "Only their stacks", "Separate page tables"], answer: 1, explanation: "Threads share the process's memory but have individual stacks and registers." },
      { id: "o2", topic: "Deadlock", prompt: "Which is NOT one of the four Coffman conditions for deadlock?", options: ["Mutual exclusion", "Hold and wait", "Preemption", "Circular wait"], answer: 2, explanation: "The condition is NO preemption; allowing preemption breaks deadlock." },
      { id: "o3", topic: "Virtual memory", prompt: "A page fault occurs when…", options: ["A program divides by zero", "A referenced page is not currently mapped in physical memory", "The CPU overheats", "Two threads write the same variable"], answer: 1, explanation: "The OS must load or map the page before the access can continue." },
      { id: "o4", topic: "Synchronisation", prompt: "A race condition happens when…", options: ["A program is slow", "The result depends on the unsynchronised timing of concurrent operations on shared data", "A thread sleeps", "Memory is freed twice"], answer: 1, explanation: "Unsynchronised concurrent access makes outcomes timing-dependent." },
      { id: "o5", topic: "System calls", prompt: "In Unix, fork() returns what value in the child process?", options: ["The child's PID", "0", "-1", "The parent's PID"], answer: 1, explanation: "fork returns 0 in the child and the child's PID in the parent." },
    ],
  },
  {
    key: "networks",
    name: "Computer Networks",
    group: "Systems",
    description: "TCP/IP, HTTP, DNS, TLS, sockets, latency and reliability.",
    prerequisites: ["fundamentals"],
    nextTopics: [
      ["OSI/TCP-IP layers", "IP addresses and ports", "What happens when you type a URL"],
      ["TCP vs UDP", "HTTP/1.1, HTTP/2, HTTP/3", "DNS resolution", "TLS handshake basics", "Sockets programming"],
      ["Congestion control", "Load balancing and CDNs", "Network debugging (tcpdump, Wireshark)", "QUIC internals"],
    ],
    projects: ["Build a simple HTTP server on raw sockets", "Chat app over TCP", "DNS lookup tool"],
    quiz: [
      { id: "n1", topic: "Transport", prompt: "Which protocol provides reliable, ordered byte-stream delivery?", options: ["UDP", "TCP", "IP", "ICMP"], answer: 1, explanation: "TCP handles retransmission, ordering and flow control." },
      { id: "n2", topic: "DNS", prompt: "What does DNS primarily do?", options: ["Encrypts traffic", "Maps domain names to records such as IP addresses", "Assigns MAC addresses", "Routes packets between ASes"], answer: 1, explanation: "DNS resolves names to records like A/AAAA." },
      { id: "n3", topic: "TCP", prompt: "The TCP connection setup is a…", options: ["Two-way handshake", "Three-way handshake (SYN, SYN-ACK, ACK)", "Four-way handshake", "No handshake"], answer: 1, explanation: "SYN, SYN-ACK, ACK establishes the connection." },
      { id: "n4", topic: "HTTP", prompt: "Which HTTP method is defined as idempotent?", options: ["POST", "PUT", "PATCH (always)", "CONNECT"], answer: 1, explanation: "Repeating the same PUT leaves the resource in the same state; POST is not idempotent." },
      { id: "n5", topic: "Status codes", prompt: "An HTTP 404 response means…", options: ["Server error", "Unauthorised", "The requested resource was not found", "Redirect"], answer: 2, explanation: "404 Not Found." },
    ],
  },
  {
    key: "databases",
    name: "Databases & SQL",
    group: "Systems",
    description: "Relational modelling, SQL, indexes, transactions and isolation, normalisation, query plans.",
    prerequisites: ["fundamentals"],
    nextTopics: [
      ["SELECT, WHERE, ORDER BY", "Joins", "Primary and foreign keys"],
      ["GROUP BY and aggregates", "Indexes and EXPLAIN", "Normalisation", "Transactions and ACID"],
      ["Isolation levels and anomalies", "Query optimisation", "Replication and partitioning", "Row Level Security"],
    ],
    projects: ["Design the schema for a course platform", "Optimise slow queries using EXPLAIN ANALYZE", "Build a reporting dashboard backed by SQL"],
    quiz: [
      { id: "db1", topic: "Joins", prompt: "A LEFT JOIN returns…", options: ["Only matching rows", "All rows from the left table, with NULLs where the right has no match", "All rows from both tables", "Only non-matching rows"], answer: 1, explanation: "Unmatched left rows are kept with NULL right-side columns." },
      { id: "db2", topic: "Indexes", prompt: "A B-tree index on column x most directly speeds up…", options: ["Every INSERT", "WHERE x = ? and range queries on x", "Queries on other columns", "Table scans of all columns"], answer: 1, explanation: "It allows logarithmic lookup and ordered range scans on x; it slows writes slightly." },
      { id: "db3", topic: "Transactions", prompt: "The 'I' in ACID stands for…", options: ["Integrity", "Isolation", "Indexing", "Idempotence"], answer: 1, explanation: "Atomicity, Consistency, Isolation, Durability." },
      { id: "db4", topic: "Aggregation", prompt: "Which clause filters groups after GROUP BY?", options: ["WHERE", "HAVING", "ORDER BY", "LIMIT"], answer: 1, explanation: "WHERE filters rows before grouping; HAVING filters groups." },
      { id: "db5", topic: "Normalisation", prompt: "Third normal form (3NF) removes…", options: ["All foreign keys", "Transitive dependencies of non-key attributes on the key", "Primary keys", "Indexes"], answer: 1, explanation: "In 3NF every non-key attribute depends only on the key, not on other non-key attributes." },
    ],
  },
  {
    key: "backend",
    name: "Backend Engineering",
    group: "Engineering",
    description: "Server-side application design: request handling, persistence, auth, caching, background jobs, observability.",
    prerequisites: ["databases", "networks"],
    nextTopics: [
      ["HTTP servers and routing", "Connecting to a database", "Environment configuration"],
      ["Authentication and authorisation", "Validation and error handling", "Caching", "Background jobs and queues", "Logging"],
      ["Scalability patterns", "Observability (metrics, tracing)", "Resilience: retries, timeouts, idempotency", "Security hardening"],
    ],
    projects: ["REST API with auth, validation and tests", "URL shortener with caching and rate limiting", "Job queue worker with retries"],
    quiz: [
      { id: "b1", topic: "Auth", prompt: "Authentication vs authorisation:", options: ["They are the same", "Authentication verifies who you are; authorisation decides what you may do", "Authorisation happens first", "Authentication is only for admins"], answer: 1, explanation: "Identity first, then permissions." },
      { id: "b2", topic: "Security", prompt: "The most reliable defence against SQL injection is…", options: ["Escaping quotes manually", "Parameterised queries / prepared statements", "Hiding error messages", "Using POST instead of GET"], answer: 1, explanation: "Parameters keep data separate from the SQL text." },
      { id: "b3", topic: "Passwords", prompt: "How should passwords be stored?", options: ["Encrypted with AES", "Plain text in a secure DB", "Hashed with a slow, salted algorithm such as bcrypt, scrypt or Argon2", "Hashed once with MD5"], answer: 2, explanation: "Slow salted hashes resist brute-force; encryption is reversible." },
      { id: "b4", topic: "Idempotency", prompt: "Why add idempotency keys to a payment endpoint?", options: ["To speed it up", "So retried requests do not create duplicate charges", "To encrypt the body", "To cache responses in the browser"], answer: 1, explanation: "Clients retry on timeouts; the key lets the server recognise duplicates." },
      { id: "b5", topic: "Caching", prompt: "What is the main risk of caching?", options: ["Higher latency", "Serving stale or inconsistent data", "Lower memory use", "More database load"], answer: 1, explanation: "Invalidation is hard; caches can serve outdated data." },
    ],
  },
  {
    key: "apis",
    name: "APIs",
    group: "Engineering",
    description: "Designing and consuming APIs: REST semantics, status codes, pagination, versioning, contracts and documentation.",
    prerequisites: ["networks"],
    nextTopics: [
      ["HTTP methods and status codes", "JSON", "Consuming a public API"],
      ["Resource design", "Pagination and filtering", "Error formats", "OpenAPI documentation", "Auth: API keys, OAuth 2.0"],
      ["Versioning and backward compatibility", "Rate limiting", "GraphQL / gRPC trade-offs", "Webhooks"],
    ],
    projects: ["Design and document an API with OpenAPI", "Client library for a public API with retries", "Webhook receiver with signature verification"],
    quiz: [
      { id: "a1", topic: "Status codes", prompt: "Which status code fits a successful POST that created a resource?", options: ["200 OK", "201 Created", "204 No Content", "302 Found"], answer: 1, explanation: "201 Created, usually with a Location header." },
      { id: "a2", topic: "Status codes", prompt: "401 vs 403:", options: ["Identical", "401 = not authenticated; 403 = authenticated but not allowed", "401 = forbidden; 403 = not found", "403 is a server error"], answer: 1, explanation: "401 means credentials are missing or invalid; 403 means they are valid but insufficient." },
      { id: "a3", topic: "Pagination", prompt: "Why prefer cursor-based pagination over offset for large, changing datasets?", options: ["It is easier to implement", "It stays stable and efficient when rows are inserted or deleted", "It supports jumping to page 1000 directly", "It needs no index"], answer: 1, explanation: "Offsets shift when data changes and get slow for large offsets." },
      { id: "a4", topic: "REST", prompt: "In REST, a URL should usually identify…", options: ["An action (verb)", "A resource (noun)", "A database table name", "A session"], answer: 1, explanation: "The method expresses the action; the URL names the resource." },
      { id: "a5", topic: "Rate limiting", prompt: "Which status code signals the client is being rate limited?", options: ["400", "429", "503", "418"], answer: 1, explanation: "429 Too Many Requests, often with Retry-After." },
    ],
  },
  {
    key: "architecture",
    name: "Software Architecture",
    group: "Engineering",
    description: "Structuring systems: modularity, layering, coupling/cohesion, design patterns, trade-off documentation.",
    prerequisites: ["java_oop"],
    nextTopics: [
      ["Separation of concerns", "Coupling and cohesion", "Layered architecture"],
      ["Common design patterns", "Dependency injection", "Domain modelling", "Architecture Decision Records"],
      ["Event-driven architecture", "Hexagonal / clean architecture", "Monolith vs microservices trade-offs", "Evolutionary architecture"],
    ],
    projects: ["Refactor a project into layers with clear interfaces", "Write ADRs for a project's key decisions", "Event-driven order pipeline"],
    quiz: [
      { id: "ar1", topic: "Coupling", prompt: "Good modular design aims for…", options: ["High coupling, low cohesion", "Low coupling, high cohesion", "High coupling, high cohesion", "No modules at all"], answer: 1, explanation: "Modules should be focused (cohesive) and depend little on each other." },
      { id: "ar2", topic: "Patterns", prompt: "Which pattern lets you add behaviour to an object dynamically by wrapping it?", options: ["Singleton", "Decorator", "Factory Method", "Observer"], answer: 1, explanation: "Decorators wrap an object implementing the same interface." },
      { id: "ar3", topic: "Dependency inversion", prompt: "Dependency inversion means high-level modules should depend on…", options: ["Low-level modules", "Abstractions", "Global variables", "Concrete database classes"], answer: 1, explanation: "Both high- and low-level modules depend on abstractions." },
      { id: "ar4", topic: "Microservices", prompt: "A key cost of microservices compared with a monolith is…", options: ["Simpler deployment", "Operational complexity and distributed-system failures", "Less network traffic", "Easier transactions"], answer: 1, explanation: "Network calls, partial failures, observability and data consistency become harder." },
      { id: "ar5", topic: "Observer", prompt: "The Observer pattern is mainly used to…", options: ["Create objects", "Notify dependents automatically when a subject's state changes", "Restrict a class to one instance", "Convert interfaces"], answer: 1, explanation: "Subscribers are notified of changes without tight coupling." },
    ],
  },
  {
    key: "testing",
    name: "Testing",
    group: "Engineering",
    description: "Unit, integration and end-to-end tests, test design, mocking, TDD, coverage and CI.",
    prerequisites: ["fundamentals"],
    nextTopics: [
      ["Writing a first unit test", "Arrange–Act–Assert", "Test runners"],
      ["Test doubles: mocks, stubs, fakes", "Integration tests with a real database", "Edge-case design", "TDD"],
      ["Property-based testing", "Contract tests", "Flaky test diagnosis", "Test strategy for a whole system"],
    ],
    projects: ["Add full test coverage to an existing project", "TDD kata series", "CI pipeline that blocks merges on failing tests"],
    quiz: [
      { id: "t1", topic: "Test pyramid", prompt: "The test pyramid suggests having the most of which kind of test?", options: ["End-to-end", "Manual", "Unit", "Load"], answer: 2, explanation: "Many fast unit tests, fewer integration tests, fewest end-to-end tests." },
      { id: "t2", topic: "Test doubles", prompt: "A mock differs from a stub mainly because a mock…", options: ["Returns canned data only", "Also verifies how it was called", "Is always slower", "Uses a real database"], answer: 1, explanation: "Mocks assert interactions; stubs just provide responses." },
      { id: "t3", topic: "TDD", prompt: "The TDD cycle is…", options: ["Code, test, deploy", "Red, green, refactor", "Plan, build, ship", "Test after release"], answer: 1, explanation: "Write a failing test, make it pass, then refactor." },
      { id: "t4", topic: "Coverage", prompt: "100% line coverage guarantees that…", options: ["The code has no bugs", "Every line executed at least once during tests", "All edge cases are tested", "Tests are well written"], answer: 1, explanation: "Coverage only measures execution, not correctness of assertions." },
      { id: "t5", topic: "Flaky tests", prompt: "A common cause of flaky tests is…", options: ["Deterministic inputs", "Dependence on timing, ordering or shared state", "Using assertions", "Small test size"], answer: 1, explanation: "Time, concurrency and shared state make results nondeterministic." },
    ],
  },
  {
    key: "git_devops",
    name: "Git & DevOps",
    group: "Engineering",
    description: "Version control workflows, CI/CD, containers, environments, deployment and monitoring.",
    prerequisites: ["fundamentals"],
    nextTopics: [
      ["Commit, branch, merge", "Remote repositories", "Writing good commit messages"],
      ["Rebase vs merge", "Pull request workflow", "CI pipelines", "Docker basics", "Environment variables and secrets"],
      ["Infrastructure as code", "Kubernetes fundamentals", "Monitoring and alerting", "Release strategies (blue/green, canary)"],
    ],
    projects: ["CI pipeline with lint, tests and build", "Dockerise a web app with a database", "Automated deployment with preview environments"],
    quiz: [
      { id: "g1", topic: "Rebase", prompt: "What does `git rebase main` do on a feature branch?", options: ["Deletes main", "Replays the branch's commits on top of main, rewriting their hashes", "Creates a merge commit", "Pushes to the remote"], answer: 1, explanation: "Rebasing rewrites history so the branch starts from main's tip." },
      { id: "g2", topic: "Staging", prompt: "`git add` moves changes into…", options: ["The remote", "The staging area (index)", "A new branch", "The stash"], answer: 1, explanation: "The index holds what the next commit will contain." },
      { id: "g3", topic: "Secrets", prompt: "Where should API secrets for a deployed app live?", options: ["In the source code", "In environment variables / a secret manager", "In the README", "In the frontend bundle"], answer: 1, explanation: "Keep secrets out of version control and client code." },
      { id: "g4", topic: "Containers", prompt: "A Docker image is…", options: ["A running process", "A read-only template from which containers are created", "A virtual machine", "A Git branch"], answer: 1, explanation: "Containers are running instances of images." },
      { id: "g5", topic: "CI", prompt: "Continuous Integration primarily means…", options: ["Deploying every hour", "Merging changes frequently and automatically building/testing each change", "Writing documentation", "Using microservices"], answer: 1, explanation: "Frequent integration with automated verification catches problems early." },
    ],
  },
  {
    key: "system_design",
    name: "System Design",
    group: "Engineering",
    description: "Designing scalable, reliable systems: estimation, data partitioning, caching, queues, consistency trade-offs.",
    prerequisites: ["backend", "databases", "networks"],
    nextTopics: [
      ["Client–server basics", "Vertical vs horizontal scaling", "Load balancers"],
      ["Caching layers", "Database replication and sharding", "Message queues", "Back-of-the-envelope estimation", "CAP theorem"],
      ["Consistency models", "Designing for failure", "Rate limiting at scale", "Real-world architecture case studies"],
    ],
    projects: ["Design doc: URL shortener at 100M users", "Design doc: notification service", "Implement a consistent-hashing demo"],
    quiz: [
      { id: "s1", topic: "CAP", prompt: "During a network partition, the CAP theorem says a distributed store must choose between…", options: ["Speed and cost", "Consistency and availability", "SQL and NoSQL", "Latency and throughput"], answer: 1, explanation: "With a partition (P), you trade consistency (C) against availability (A)." },
      { id: "s2", topic: "Scaling", prompt: "Horizontal scaling means…", options: ["Buying a bigger server", "Adding more machines", "Adding more indexes", "Using a faster disk"], answer: 1, explanation: "Scale out by adding nodes, as opposed to scaling up one machine." },
      { id: "s3", topic: "Sharding", prompt: "Consistent hashing is used to…", options: ["Encrypt keys", "Minimise data movement when nodes are added or removed", "Sort data", "Compress data"], answer: 1, explanation: "Only about K/N keys move when the cluster changes." },
      { id: "s4", topic: "Queues", prompt: "A message queue between services mainly provides…", options: ["Stronger consistency", "Decoupling and buffering of load spikes", "Lower storage use", "Faster synchronous responses"], answer: 1, explanation: "Producers and consumers work at their own pace." },
      { id: "s5", topic: "Estimation", prompt: "Roughly how many seconds are in a day (useful for QPS estimates)?", options: ["8,640", "86,400", "864,000", "3,600"], answer: 1, explanation: "24 × 3,600 = 86,400 (≈10^5)." },
    ],
  },
];

// Option order is shuffled deterministically (seeded from the skill and question
// ids), so the layout is stable between page loads and server-side grading, and
// the correct answers of one skill are spread across every position: picking the
// same position for every question can never score more than two out of five.
function seededRandom(seed: string) {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  let a = h >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffled<T>(items: T[], rand: () => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

function shuffleQuiz(skill: SkillDef): QuizQuestion[] {
  const rand = seededRandom(`mentoros-quiz:${skill.key}`);
  let targets: number[] = [];
  return skill.quiz.map((q) => {
    if (!targets.length) targets = shuffled(q.options.map((_, i) => i), rand);
    const target = Math.min(targets.shift()!, q.options.length - 1);
    const wrong = shuffled(q.options.filter((_, i) => i !== q.answer), rand);
    const options = [...wrong.slice(0, target), q.options[q.answer], ...wrong.slice(target)];
    return { ...q, options, answer: target };
  });
}

export const SKILLS: SkillDef[] = CATALOG.map((s) => ({ ...s, quiz: shuffleQuiz(s) }));

export const SKILL_KEYS = SKILLS.map((s) => s.key);
export const skillByKey = (key: string) => SKILLS.find((s) => s.key === key);
export const skillName = (key: string) => skillByKey(key)?.name ?? key;

export function levelLabel(level: number | null | undefined): string {
  if (level == null) return "Not assessed";
  const l = LEVELS[Math.max(0, Math.min(5, Math.round(level)))];
  return `${level.toFixed(level % 1 ? 1 : 0)} · ${l.label}`;
}

/** Strips answers so the quiz can be sent to the browser. */
export function publicQuiz(skill: SkillDef) {
  return skill.quiz.map(({ id, prompt, options, topic }) => ({ id, prompt, options, topic }));
}

export interface QuizGrade {
  score: number;
  max: number;
  level: number;
  strengths: string[];
  weaknesses: string[];
  results: { id: string; correct: boolean; chosen: number | null; answer: number; explanation: string }[];
}

/** Grades a quiz. Score fraction maps linearly onto 0..QUIZ_LEVEL_CAP. */
export function gradeQuiz(skill: SkillDef, answers: Record<string, number | null>): QuizGrade {
  const results = skill.quiz.map((q) => {
    const chosen = answers[q.id] ?? null;
    return { id: q.id, correct: chosen === q.answer, chosen, answer: q.answer, explanation: q.explanation };
  });
  const score = results.filter((r) => r.correct).length;
  const max = skill.quiz.length;
  const level = Math.round((score / max) * QUIZ_LEVEL_CAP * 10) / 10;
  const strengths = [...new Set(skill.quiz.filter((q, i) => results[i].correct).map((q) => q.topic))];
  const weaknesses = [...new Set(skill.quiz.filter((q, i) => !results[i].correct).map((q) => q.topic))];
  return { score, max, level, strengths, weaknesses, results };
}

export function levelBand(level: number): 0 | 1 | 2 {
  return level < 2 ? 0 : level < 4 ? 1 : 2;
}
